import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { expect, test } from '@playwright/test'
import {
  activeSessionsRunning,
  asUser,
  cleanupPartMoveFixture,
  createPartMoveFixture,
  partItemFacts,
  requireTrackingOnDest,
  sessionsWaitingOnLock,
  startPsqlSession,
  waitFor,
  type PartMoveFixture,
} from './fixtures/db'

/**
 * Verificación en vivo de B3b (`docs/repuestos-y-flujos.md` §2.2, §6.8, §12): el
 * cambio de fase de un repuesto con CONEXIONES REALES. Una sonda de
 * `test/sql-parity` es una sola transacción: no puede probar «dos movimientos
 * simultáneos del mismo ítem», que es el criterio de terminado de B3 que no se
 * lee en el SQL. Acá hay dos transacciones abiertas a la vez.
 *
 * Sin pantalla todavía (B4): no se abre ninguna página. Los casos van por
 * `psql` (dos sesiones, cada una un backend de Postgres) y por la API REST de
 * verdad (`supabase-js` con la sesión de cada usuario del seed → PostgREST →
 * un backend por petición), que es por donde la va a llamar la app.
 *
 * Cómo se vuelve DETERMINISTA lo que es una carrera:
 *  - Caso 1: la sesión A mueve el ítem y se queda dormida con la transacción
 *    ABIERTA (la fila bloqueada); recién cuando un tercero la ve dormida arranca
 *    la B. Se comprueba, mirando `pg_stat_activity`, que B está esperando un
 *    candado —no que corrió después— y que tardó lo que A tardó en soltarlo.
 *  - Casos 2 y 3: una sesión «bloqueadora» sostiene la fila; las dos peticiones
 *    HTTP se mandan a la vez y se comprueba que las DOS están esperando el
 *    candado antes de soltarlo. Quién gana es lo único que no se fija.
 *
 * POR QUÉ EL CASO HTTP VA POR EL LOTE Y NO POR LA RPC DE UN ÍTEM. Medido contra
 * este stack: PostgREST REINTENTA toda transacción que termina en `40001`
 * (hasql-transaction la trata como un conflicto transitorio) y un `40001` que sale
 * de una comprobación determinística —la fase esperada ya cambió— no deja de
 * salir: la petición queda colgada hasta el timeout de Kong (60 s,
 * «The upstream server is timing out») y nunca llega el mensaje. Pasa con
 * cualquier RPC que levante 40001 (`change_part_item_state`, y también
 * `update_part_state` de B2a: es previo a B3b). Un `P0001` vuelve en ~30 ms. El
 * LOTE no levanta el 40001: lo atrapa por ítem y lo devuelve COMO DATO
 * (`error_code: '40001'`), así que por HTTP es el camino que funciona. Ver
 * `docs/DECISIONES.md`, B3b.
 *
 * Los usuarios son los del seed local (password fija, el stack es local):
 * `owner` y `admin` tienen `parts.item.advance` desde B3a; `asesor3` no.
 */

const SUPABASE_URL = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? ''
const KEY = process.env['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] ?? ''
const PASSWORD = 'password123'

if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(SUPABASE_URL)) {
  throw new Error(
    `NEXT_PUBLIC_SUPABASE_URL ("${SUPABASE_URL}") no apunta al stack local: este spec usa la password fija del seed.`,
  )
}

async function signedIn(email: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL, KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await client.auth.signInWithPassword({
    email,
    password: PASSWORD,
  })
  if (error) {
    throw new Error(`No se pudo entrar como ${email}: ${error.message}`)
  }
  return client
}

test.describe('B3b — el cambio de fase de un repuesto con conexiones reales', () => {
  let fx: PartMoveFixture

  test.beforeEach(() => {
    fx = createPartMoveFixture()
  })

  test.afterEach(() => {
    cleanupPartMoveFixture(fx)
  })

  test('dos conexiones, el MISMO ítem y la MISMA fase esperada: la segunda espera el candado y da 40001, sin un segundo historial', async () => {
    const sleep = '3.31'
    // A: mueve el ítem y se queda dormida con la transacción abierta.
    const a = startPsqlSession(`
      begin;
      ${asUser(
        fx.ownerId,
        `select public.change_part_item_state('${fx.itemId}', '${fx.states.dest}', 'mueve A', '${fx.states.init}');
         select pg_sleep(${sleep});`,
      )}
      commit;`)
    await waitFor(
      'que A termine de mover y quede dormida con la fila bloqueada',
      () => activeSessionsRunning(`pg_sleep(${sleep})`) === 1,
    )

    // B: intenta mover el MISMO ítem, esperando la MISMA fase (la que A ya cambió).
    const b = startPsqlSession(`
      begin;
      ${asUser(
        fx.adminId,
        `select public.change_part_item_state('${fx.itemId}', '${fx.states.other}', 'mueve B', '${fx.states.init}');`,
      )}
      commit;`)
    // B está BLOQUEADA por el candado de A (no corrió después: espera ahora).
    await waitFor(
      'que B quede esperando el candado de la fila',
      () => sessionsWaitingOnLock('change_part_item_state') >= 1,
    )
    expect(partItemFacts(fx.itemId).history).toEqual([]) // A todavía no commiteó

    const [ra, rb] = await Promise.all([a.done, b.done])

    expect(ra.code, ra.stderr).toBe(0)
    // B falló con 40001 (psql con ON_ERROR_STOP sale con 3), y no escribió nada.
    expect(rb.code).toBe(3)
    expect(rb.stderr).toMatch(/40001/)
    expect(rb.stderr).toMatch(/cambió en otra pestaña/)
    // Y esperó de verdad: arrancó cuando A ya llevaba un rato y terminó cuando A soltó.
    expect(rb.ms).toBeGreaterThan(1_000)

    // Nunca un doble historial: UNO solo, el de A.
    expect(partItemFacts(fx.itemId)).toEqual({
      stateName: fx.names.dest,
      history: [[fx.names.init, fx.names.dest, 'mueve A']],
      auditRows: 1,
    })
  })

  test('dos peticiones HTTP a la vez por el LOTE (owner y admin), las dos bloqueadas en la fila: exactamente una mueve y la otra recibe el 40001 como dato', async () => {
    const owner = await signedIn('owner@importadora.bo')
    const admin = await signedIn('admin@importadora.bo')
    const sleep = '3.47'
    // Una sesión sostiene la fila: así las dos peticiones están EN VUELO a la vez.
    const blocker = startPsqlSession(`
      begin;
      select 1 from part_items where id = '${fx.itemId}' for update;
      select pg_sleep(${sleep});
      commit;`)
    await waitFor(
      'que la sesión bloqueadora tenga la fila',
      () => activeSessionsRunning(`pg_sleep(${sleep})`) === 1,
    )

    // `rpc()` de supabase-js es PEREZOSO: no manda la petición hasta que alguien
    // la espera. `Promise.resolve` la despacha ya, que es lo que se quiere acá:
    // las dos EN VUELO a la vez, bloqueadas en la fila.
    const move = (client: SupabaseClient, to: string, note: string) =>
      Promise.resolve(
        client.rpc('change_part_items_state', {
          p_item_ids: [fx.itemId],
          p_to_state_id: to,
          p_note: note,
          p_expected_state_ids: [fx.states.init],
        }),
      )
    const fromOwner = move(owner, fx.states.dest, 'owner')
    const fromAdmin = move(admin, fx.states.other, 'admin')
    await waitFor(
      'que las DOS peticiones estén esperando el candado',
      () => sessionsWaitingOnLock('change_part_items_state') >= 2,
    )
    expect((await blocker.done).code).toBe(0)
    const [ro, rad] = await Promise.all([fromOwner, fromAdmin])

    const results = [
      { who: 'owner', to: fx.names.dest, res: ro },
      { who: 'admin', to: fx.names.other, res: rad },
    ]
    const seen = JSON.stringify(
      results.map((r) => ({
        who: r.who,
        error: r.res.error,
        data: r.res.data,
      })),
    )
    // Ninguna petición falló: el conflicto viaja en el cuerpo, fila por ítem.
    for (const r of results) {
      expect(r.res.error, seen).toBeNull()
      expect(r.res.data, seen).toHaveLength(1)
    }
    const winners = results.filter((r) => r.res.data?.[0]?.ok === true)
    const losers = results.filter((r) => r.res.data?.[0]?.ok === false)
    expect(winners, seen).toHaveLength(1)
    expect(losers, seen).toHaveLength(1)
    expect(losers[0]?.res.data?.[0]).toEqual({
      item_id: fx.itemId,
      ok: false,
      error_code: '40001',
      reason: expect.stringMatching(/cambió en otra pestaña/),
    })

    // El historial es el del que ganó, y es UNO.
    const winner = winners[0]!
    expect(partItemFacts(fx.itemId)).toEqual({
      stateName: winner.to,
      history: [[fx.names.init, winner.to, winner.who]],
      auditRows: 1,
    })
  })

  test('sin fase esperada el candado igual serializa: la segunda se evalúa contra la fase NUEVA y no hay un doble historial', async () => {
    const owner = await signedIn('owner@importadora.bo')
    const admin = await signedIn('admin@importadora.bo')
    const sleep = '3.53'
    const blocker = startPsqlSession(`
      begin;
      select 1 from part_items where id = '${fx.itemId}' for update;
      select pg_sleep(${sleep});
      commit;`)
    await waitFor(
      'que la sesión bloqueadora tenga la fila',
      () => activeSessionsRunning(`pg_sleep(${sleep})`) === 1,
    )

    // Ver el comentario del caso anterior: `Promise.resolve` despacha la petición.
    const move = (client: SupabaseClient, note: string) =>
      Promise.resolve(
        client.rpc('change_part_item_state', {
          p_item_id: fx.itemId,
          p_to_state_id: fx.states.dest,
          p_note: note,
        }),
      )
    const fromOwner = move(owner, 'owner')
    const fromAdmin = move(admin, 'admin')
    await waitFor(
      'que las DOS peticiones estén esperando el candado',
      () => sessionsWaitingOnLock('change_part_item_state') >= 2,
    )
    expect((await blocker.done).code).toBe(0)
    const [ro, rad] = await Promise.all([fromOwner, fromAdmin])

    const outcomes = [ro, rad]
    expect(outcomes.filter((r) => r.error === null)).toHaveLength(1)
    // La que llegó segunda ya encuentra al ítem en el destino: no hay camino
    // destino → destino. Es P0001, no 40001: no traía fase esperada.
    const loser = outcomes.find((r) => r.error !== null)
    expect(loser?.error?.code).toBe('P0001')
    expect(loser?.error?.message).toBe(
      'Transición no permitida entre esos estados',
    )
    const facts = partItemFacts(fx.itemId)
    expect(facts.stateName).toBe(fx.names.dest)
    expect(facts.history).toHaveLength(1)
    expect(facts.auditRows).toBe(1)
  })

  test('por la API: sin parts.item.advance, 42501; con la clave, un lote mueve los que cumplen y reporta el bloqueado', async () => {
    requireTrackingOnDest(fx)
    const advisor = await signedIn('asesor3@importadora.bo')
    const owner = await signedIn('owner@importadora.bo')

    // Sin la clave: 42501, de las dos RPC, y el ítem no se mueve.
    const single = await advisor.rpc('change_part_item_state', {
      p_item_id: fx.itemId,
      p_to_state_id: fx.states.dest,
    })
    expect(single.error?.code).toBe('42501')
    const batchNoKey = await advisor.rpc('change_part_items_state', {
      p_item_ids: [fx.itemId],
      p_to_state_id: fx.states.dest,
    })
    expect(batchNoKey.error?.code).toBe('42501')
    expect(partItemFacts(fx.itemId).stateName).toBe(fx.names.init)

    // Con la clave: el que tiene tracking se mueve; el que no, queda bloqueado
    // por el requisito de dato, con su motivo, sin frenar al otro.
    const batch = await owner.rpc('change_part_items_state', {
      p_item_ids: [fx.itemBareId, fx.itemId],
      p_to_state_id: fx.states.dest,
      p_note: 'lote e2e',
      p_expected_state_ids: [fx.states.init, fx.states.init],
    })
    expect(batch.error).toBeNull()
    expect(batch.data).toEqual([
      {
        item_id: fx.itemBareId,
        ok: false,
        error_code: 'P0001',
        reason: `Faltan datos obligatorios para "${fx.names.dest}": Tracking`,
      },
      { item_id: fx.itemId, ok: true, error_code: null, reason: null },
    ])
    expect(partItemFacts(fx.itemBareId)).toEqual({
      stateName: fx.names.init,
      history: [],
      auditRows: 0,
    })
    expect(partItemFacts(fx.itemId)).toEqual({
      stateName: fx.names.dest,
      history: [[fx.names.init, fx.names.dest, 'lote e2e']],
      auditRows: 1,
    })
  })
})
