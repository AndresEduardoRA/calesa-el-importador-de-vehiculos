import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { expect, test } from '@playwright/test'
import {
  activeSessionsRunning,
  asUser,
  chinaUnitCount,
  chinaUnitFacts,
  cleanupChinaUnitsByPrefix,
  createChinaUnitsFixture,
  seedChinaUnit,
  sessionsWaitingOnLock,
  setChinaQuoteN,
  startPsqlSession,
  waitFor,
  type ChinaUnitsFixture,
} from './fixtures/db'

/**
 * Verificación en vivo de C2 (`docs/flujos-por-origen.md` §2.2, §6.3, §12): las unidades China con
 * CONEXIONES REALES. Una sonda de `test/sql-parity` es una sola transacción y no puede probar el
 * criterio de terminado que más importa de C2: **dos llamadas simultáneas que sumarían más de N
 * dejan exactamente N**. Acá hay dos transacciones abiertas a la vez.
 *
 * Sin pantalla todavía (C3): no se abre ninguna página. Los casos van por `psql` (dos sesiones,
 * cada una un backend de Postgres) y por la API REST de verdad (`supabase-js` con la sesión de cada
 * usuario del seed → PostgREST → un backend por petición), que es por donde la va a llamar la app.
 *
 * Cómo se vuelve DETERMINISTA lo que es una carrera (el patrón de `repuestos-movimiento.spec.ts`):
 * la sesión A hace lo suyo y se queda dormida con la transacción ABIERTA (la cotización bloqueada);
 * recién cuando un tercero la ve dormida arranca la B. Se comprueba, mirando `pg_stat_activity`,
 * que B está esperando un candado —no que corrió después— y que tardó lo que A tardó en soltarlo.
 *
 * Los usuarios son los del seed local (password fija, el stack es local): `owner` y `admin` tienen
 * las tres claves `china.unit.*` desde C2; `asesor3` ninguna.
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

/** Una sesión que crea `count` unidades de la venta como `userId` y se duerme con la transacción abierta. */
function createAndSleep(
  fx: ChinaUnitsFixture,
  userId: string,
  quoteId: string,
  count: number,
  sleep: string,
) {
  return startPsqlSession(`
    begin;
    ${asUser(
      userId,
      `select public.create_china_units_from_quote('${quoteId}', ${count}, '${fx.states.init}');
       select pg_sleep(${sleep});`,
    )}
    commit;`)
}

/** La misma llamada, sin dormirse: la que tiene que esperar el candado. */
function createNow(
  fx: ChinaUnitsFixture,
  userId: string,
  quoteId: string,
  count: number,
) {
  return startPsqlSession(`
    begin;
    ${asUser(
      userId,
      `select public.create_china_units_from_quote('${quoteId}', ${count}, '${fx.states.init}');`,
    )}
    commit;`)
}

test.describe('C2 — las unidades China con conexiones reales', () => {
  let fx: ChinaUnitsFixture

  test.beforeAll(() => {
    fx = createChinaUnitsFixture()
  })

  test.afterAll(() => {
    cleanupChinaUnitsByPrefix()
  })

  test('N = 1 (sin fila): dos sesiones piden la unidad a la vez y queda EXACTAMENTE una', async () => {
    const q = fx.quotes.one
    const sleep = '3.31'
    const a = createAndSleep(fx, fx.ownerId, q, 1, sleep)
    await waitFor(
      'que A termine de crear y quede dormida con la cotización bloqueada',
      () => activeSessionsRunning(`pg_sleep(${sleep})`) === 1,
    )
    const b = createNow(fx, fx.adminId, q, 1)
    await waitFor(
      'que B quede esperando el candado de la cotización',
      () => sessionsWaitingOnLock('create_china_units_from_quote') >= 1,
    )
    // A todavía no commiteó: nada a la vista.
    expect(chinaUnitCount(q)).toBe(0)

    const [ra, rb] = await Promise.all([a.done, b.done])

    expect(ra.code, ra.stderr).toBe(0)
    // B falló con 23514 (psql con ON_ERROR_STOP sale con 3): el rechazo de la regla, no un
    // reintento de PostgREST, y esperó de verdad.
    expect(rb.code).toBe(3)
    expect(rb.stderr).toMatch(/23514/)
    expect(rb.stderr).toMatch(/Esta venta ya tiene su unidad/)
    expect(rb.ms).toBeGreaterThan(1_000)
    expect(chinaUnitCount(q)).toBe(1)
  })

  test('N = 3: dos sesiones piden DOS cada una y las que suman más de N no se crean: queda lo de la primera, con los tres números', async () => {
    const q = fx.quotes.twoAndTwo
    const sleep = '3.37'
    const a = createAndSleep(fx, fx.ownerId, q, 2, sleep)
    await waitFor(
      'que A termine de crear y quede dormida',
      () => activeSessionsRunning(`pg_sleep(${sleep})`) === 1,
    )
    const b = createNow(fx, fx.adminId, q, 2)
    await waitFor(
      'que B quede esperando el candado',
      () => sessionsWaitingOnLock('create_china_units_from_quote') >= 1,
    )
    expect(chinaUnitCount(q)).toBe(0)

    const [ra, rb] = await Promise.all([a.done, b.done])

    expect(ra.code, ra.stderr).toBe(0)
    expect(rb.code).toBe(3)
    expect(rb.stderr).toMatch(/23514/)
    expect(rb.stderr).toMatch(
      /Esta venta cubre 3 unidades y ya tiene 2: se puede crear 1 más/,
    )
    // La segunda se rechazó ENTERA: no creó ni una de sus dos.
    expect(chinaUnitCount(q)).toBe(2)
  })

  test('N = 3 con dos ya creadas: dos sesiones piden la última a la vez y quedan EXACTAMENTE N', async () => {
    const q = fx.quotes.lastOne
    seedChinaUnit(fx, q, 'la 1')
    seedChinaUnit(fx, q, 'la 2')
    expect(chinaUnitCount(q)).toBe(2)
    const sleep = '3.41'
    const a = createAndSleep(fx, fx.ownerId, q, 1, sleep)
    await waitFor(
      'que A termine de crear y quede dormida',
      () => activeSessionsRunning(`pg_sleep(${sleep})`) === 1,
    )
    const b = createNow(fx, fx.adminId, q, 1)
    await waitFor(
      'que B quede esperando el candado',
      () => sessionsWaitingOnLock('create_china_units_from_quote') >= 1,
    )

    const [ra, rb] = await Promise.all([a.done, b.done])

    expect(ra.code, ra.stderr).toBe(0)
    expect(rb.code).toBe(3)
    expect(rb.stderr).toMatch(/Esta venta ya tiene sus 3 unidades/)
    expect(chinaUnitCount(q)).toBe(3)
  })

  test('la cota está en el INSERT, no sólo en la RPC: dos INSERT directos de una venta de una unidad dejan UNA', async () => {
    const q = fx.quotes.trigger
    const sleep = '3.43'
    const insert = (label: string) =>
      `insert into public.china_units (quote_id, model_label, client_name, current_state_id)
       values ('${q}', 'E2E C2 ${label}', 'E2E C2 cliente', '${fx.states.init}');`
    // Sin la RPC: ni ella ni su candado. Lo único que serializa es el trigger BEFORE INSERT.
    const a = startPsqlSession(
      `begin; ${insert('trigger A')} select pg_sleep(${sleep}); commit;`,
    )
    await waitFor(
      'que A inserte y quede dormida con la cotización bloqueada por el trigger',
      () => activeSessionsRunning(`pg_sleep(${sleep})`) === 1,
    )
    const b = startPsqlSession(`begin; ${insert('trigger B')} commit;`)
    await waitFor(
      'que el INSERT de B quede esperando el candado que toma el trigger',
      () => sessionsWaitingOnLock('E2E C2 trigger B') >= 1,
    )

    const [ra, rb] = await Promise.all([a.done, b.done])

    expect(ra.code, ra.stderr).toBe(0)
    expect(rb.code).toBe(3)
    expect(rb.stderr).toMatch(/23514/)
    expect(rb.stderr).toMatch(/Esta venta cubre 1 unidad y ya tiene 1/)
    expect(chinaUnitCount(q)).toBe(1)
  })

  test('dos conexiones, la MISMA unidad y la MISMA fase esperada: la segunda espera el candado y da PT409, sin un segundo historial', async () => {
    setChinaQuoteN(fx.quotes.move, 8)
    const unit = seedChinaUnit(fx, fx.quotes.move, 'mover psql')
    const sleep = '3.47'
    // A: mueve la unidad y se queda dormida con la transacción abierta (la fila bloqueada).
    const a = startPsqlSession(`
      begin;
      ${asUser(
        fx.ownerId,
        `select public.change_china_unit_state('${unit}', '${fx.states.dest}', 'mueve A', '${fx.states.init}');
         select pg_sleep(${sleep});`,
      )}
      commit;`)
    await waitFor(
      'que A termine de mover y quede dormida con la fila bloqueada',
      () => activeSessionsRunning(`pg_sleep(${sleep})`) === 1,
    )
    // B: intenta mover la MISMA unidad esperando la MISMA fase (la que A ya cambió).
    const b = startPsqlSession(`
      begin;
      ${asUser(
        fx.adminId,
        `select public.change_china_unit_state('${unit}', '${fx.states.other}', 'mueve B', '${fx.states.init}');`,
      )}
      commit;`)
    await waitFor(
      'que B quede esperando el candado de la fila',
      () => sessionsWaitingOnLock('change_china_unit_state') >= 1,
    )
    expect(chinaUnitFacts(unit).history).toEqual([]) // A todavía no commiteó

    const [ra, rb] = await Promise.all([a.done, b.done])

    expect(ra.code, ra.stderr).toBe(0)
    // B falló con PT409 y no escribió nada.
    expect(rb.code).toBe(3)
    expect(rb.stderr).toMatch(/PT409/)
    expect(rb.stderr).toMatch(/cambió en otra pestaña/)
    expect(rb.ms).toBeGreaterThan(1_000)
    // Nunca un doble historial: UNO solo, el de A.
    expect(chinaUnitFacts(unit)).toEqual({
      stateName: fx.names.dest,
      history: [[fx.names.init, fx.names.dest, 'mueve A']],
      auditRows: 1,
    })
  })

  test('dos peticiones HTTP a la vez por el LOTE (owner y admin), las dos bloqueadas en la fila: exactamente una mueve y la otra recibe el PT409 como dato', async () => {
    const unit = seedChinaUnit(fx, fx.quotes.move, 'mover http')
    const owner = await signedIn('owner@importadora.bo')
    const admin = await signedIn('admin@importadora.bo')
    const sleep = '3.53'
    // Una sesión sostiene la fila: así las dos peticiones están EN VUELO a la vez.
    const blocker = startPsqlSession(`
      begin;
      select 1 from china_units where id = '${unit}' for update;
      select pg_sleep(${sleep});
      commit;`)
    await waitFor(
      'que la sesión bloqueadora tenga la fila',
      () => activeSessionsRunning(`pg_sleep(${sleep})`) === 1,
    )

    // `rpc()` de supabase-js es PEREZOSO: no manda la petición hasta que alguien la espera.
    // `Promise.resolve` la despacha ya, que es lo que se quiere acá.
    const move = (client: SupabaseClient, to: string, note: string) =>
      Promise.resolve(
        client.rpc('change_china_units_state', {
          p_unit_ids: [unit],
          p_to_state_id: to,
          p_note: note,
          p_expected_state_ids: [fx.states.init],
        }),
      )
    const fromOwner = move(owner, fx.states.dest, 'owner')
    const fromAdmin = move(admin, fx.states.other, 'admin')
    await waitFor(
      'que las DOS peticiones estén esperando el candado',
      () => sessionsWaitingOnLock('change_china_units_state') >= 2,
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
    // Ninguna petición falló: el conflicto viaja en el cuerpo, fila por unidad.
    for (const r of results) {
      expect(r.res.error, seen).toBeNull()
      expect(r.res.data, seen).toHaveLength(1)
    }
    const winners = results.filter((r) => r.res.data?.[0]?.ok === true)
    const losers = results.filter((r) => r.res.data?.[0]?.ok === false)
    expect(winners, seen).toHaveLength(1)
    expect(losers, seen).toHaveLength(1)
    expect(losers[0]?.res.data?.[0]).toEqual({
      unit_id: unit,
      ok: false,
      error_code: 'PT409',
      reason: expect.stringMatching(/cambió en otra pestaña/),
    })
    // El historial es el del que ganó, y es UNO.
    const winner = winners[0]!
    expect(chinaUnitFacts(unit)).toEqual({
      stateName: winner.to,
      history: [[fx.names.init, winner.to, winner.who]],
      auditRows: 1,
    })
  })

  test('una fase esperada vieja por supabase.rpc() vuelve como conflicto en menos de 2 s, con HTTP 409, PT409 y el mensaje intacto', async () => {
    const unit = seedChinaUnit(fx, fx.quotes.move, 'mover 409')
    const owner = await signedIn('owner@importadora.bo')
    const started = Date.now()
    // `rpc()` es perezoso: el `await` es lo que manda la petición. La unidad está en `init`.
    const res = await owner.rpc('change_china_unit_state', {
      p_unit_id: unit,
      p_to_state_id: fx.states.dest,
      p_expected_state_id: fx.states.other,
    })
    const ms = Date.now() - started
    const seen = `${ms} ms · ${JSON.stringify({ status: res.status, error: res.error })}`
    expect(res.error?.code, seen).toBe('PT409')
    expect(res.status, seen).toBe(409)
    expect(res.error?.message, seen).toMatch(/La unidad cambió en otra pestaña/)
    expect(ms, seen).toBeLessThan(2_000)
    // …y no escribió nada.
    expect(chinaUnitFacts(unit).stateName).toBe(fx.names.init)
  })

  test('por la API: sin las claves china.unit.* no se lee ninguna unidad ni se crea, anota o mueve; con ellas, sí', async () => {
    const q = fx.quotes.move
    const unit = seedChinaUnit(fx, q, 'api')
    const advisor = await signedIn('asesor3@importadora.bo')
    const owner = await signedIn('owner@importadora.bo')

    // Lectura: la RLS no devuelve ninguna fila (sin error), ni de la unidad ni de su historial.
    const seenByAdvisor = await advisor.from('china_units').select('id')
    expect(seenByAdvisor.error).toBeNull()
    expect(seenByAdvisor.data).toEqual([])
    const historyByAdvisor = await advisor
      .from('china_unit_state_history')
      .select('id')
    expect(historyByAdvisor.data).toEqual([])
    // …y el dueño las lee.
    const seenByOwner = await owner
      .from('china_units')
      .select('id')
      .eq('id', unit)
    expect(seenByOwner.data).toEqual([{ id: unit }])

    // Escritura por RPC: 42501 con su mensaje, y no queda nada.
    const before = chinaUnitCount(q)
    const create = await advisor.rpc('create_china_units_from_quote', {
      p_quote_id: q,
      p_count: 1,
      p_state_id: fx.states.init,
    })
    expect(create.error?.code).toBe('42501')
    expect(create.error?.message).toBe(
      'No tenés permiso para crear unidades China.',
    )
    const setN = await advisor.rpc('set_china_quote_units', {
      p_quote_id: q,
      p_units_count: 9,
    })
    expect(setN.error?.code).toBe('42501')
    const move = await advisor.rpc('change_china_unit_state', {
      p_unit_id: unit,
      p_to_state_id: fx.states.dest,
    })
    expect(move.error?.code).toBe('42501')
    expect(move.error?.message).toBe(
      'No tenés permiso para mover unidades China de fase.',
    )
    expect(chinaUnitCount(q)).toBe(before)
    expect(chinaUnitFacts(unit).stateName).toBe(fx.names.init)

    // Con las claves, el dueño anota N y crea por la API; quien lee la cotización ve la cantidad.
    const ok = await owner.rpc('set_china_quote_units', {
      p_quote_id: q,
      p_units_count: 9,
    })
    expect(ok.error).toBeNull()
    const quantity = await advisor
      .from('china_quote_units')
      .select('units_count')
      .eq('quote_id', q)
    expect(quantity.data).toEqual([{ units_count: 9 }])
    const made = await owner.rpc('create_china_units_from_quote', {
      p_quote_id: q,
      p_count: 1,
      p_state_id: fx.states.init,
    })
    expect(made.error).toBeNull()
    expect(made.data).toHaveLength(1)
    expect(chinaUnitCount(q)).toBe(before + 1)
  })
})
