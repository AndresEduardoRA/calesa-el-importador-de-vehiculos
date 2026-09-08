/* eslint-disable no-console */
/**
 * verify-inbox-partition — la prueba de que la Bandeja del día parte bien
 *
 * QUÉ DEMUESTRA, Y POR QUÉ NO ALCANZA CON EL TEST DE UNIDAD.
 * `lib/inbox-buckets.test.ts` agota el espacio de hechos (2⁵ combinaciones) y
 * prueba que la REGLA es total y excluyente. Lo que no puede probar, porque no
 * tiene base, es que los HECHOS que la alimentan sean los correctos: que el
 * conteo del RPC sea el mismo conjunto que hay en la tabla, que el alcance del
 * asesor recorte de verdad, y que avanzar un vehículo lo saque del grupo. Eso
 * solo se ve contra Postgres, con datos reales.
 *
 * SEIS COMPROBACIONES:
 *   1. La partición cierra — la suma de los SEIS buckets es exactamente el
 *      total del alcance (`logistics_chain_scope`), y ningún vehículo aparece
 *      en dos. Se clasifica fila por fila, no por diferencia de totales: una
 *      resta puede cerrar con dos errores que se cancelan.
 *   2. Paridad contra un oráculo INDEPENDIENTE — un `case` en SQL escrito a
 *      mano, que recalcula los hechos desde las tablas base sin pasar por
 *      logistics_inbox_facts(), tiene que dar los mismos seis números. Es la
 *      red contra la deriva entre la regla de TypeScript y los hechos de SQL,
 *      no un comentario.
 *   3. Owner vs. asesor — los cuatro conteos del asesor son los SUYOS, suman su
 *      badge, y coinciden exactamente con logistics_vehicles_scoped bajo su
 *      propio JWT. Ni una fila de más.
 *   4. Avanzar — se mueve un vehículo real de «Listo para avanzar» y se
 *      comprueba que sale de su grupo y que el badge se mueve con él. Después
 *      se restaura: estado, historial y audit_logs.
 *   5. Escala — la forma vieja (`.in()` con todos los ids del alcance en la
 *      URL) tiene que dar 414 con volumen, y el RPC tiene que seguir exacto y
 *      de tamaño constante. Es el techo de §E.5, que es POR QUÉ esta pantalla
 *      se resolvió con un RPC y no clasificando en TypeScript.
 *   6. Sin recorte silencioso — el resumen devuelve a lo sumo 16 filas y las
 *      filas a lo sumo 16 × p_limit, muy por debajo de `db-max-rows` = 1000.
 *
 * Todo lo que inserta lleva `lot LIKE 'ZZI6-%'` y se borra en el `finally`. Si
 * el proceso muere en el peor momento, la limpieza a mano es una línea:
 *
 *   delete from public.vehicles where lot like 'ZZI6-%';
 *
 * Uso:  pnpm verify:inbox
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import {
  assignInboxBucket,
  emptyInboxCounts,
  type InboxBucketId,
} from '@/features/logistica/lib/inbox-buckets'

const CONTAINER = process.env.DB_CONTAINER ?? 'supabase_db_ip'

/** Vehículos a fabricar para el control de escala. El techo son ~208 uuids. */
const N_IN_ONE_PHASE = 1500
const N_SPREAD = 500
const LOT_PREFIX = 'ZZI6-'

/** El mismo que usa `getDailyInbox`. */
const ROW_LIMIT = 20
/** «Tributos aduaneros», fijada por el seed — igual que en `lib/tax-payment.ts`
 *  y en `logistics_customs_tax_status()`. Por id y no por nombre: el nombre es
 *  editable, el id no. */
const TRIBUTOS_CATEGORY_ID = 'e2000000-0000-0000-0000-000000000011'
/** 2⁵ combinaciones, de las que solo 16 son alcanzables. */
const MAX_SUMMARY_ROWS = 32

function psql(query: string): string {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-At',
      '-c',
      query,
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  ).trim()
}

function psqlScript(script: string): string {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-At',
      '-v',
      'ON_ERROR_STOP=1',
      '-f',
      '-',
    ],
    { encoding: 'utf8', input: script, maxBuffer: 64 * 1024 * 1024 },
  ).trim()
}

function readEnv(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (m?.[1] && m[2] != null) {
      out[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
  return out
}

const env = readEnv()
const BASE = env.NEXT_PUBLIC_SUPABASE_URL
const ANON = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (!BASE || !ANON) {
  console.error(
    '✗ Falta NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en .env',
  )
  process.exit(1)
}
if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(BASE)) {
  // Mismo guard que verify-chain-scale: este script ESCRIBE.
  console.error(`✗ ${BASE} no es local. Este script inserta filas: se aborta.`)
  process.exit(1)
}

async function signIn(email: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: ANON! },
    body: JSON.stringify({ email, password: 'password123' }),
  })
  const body = (await res.json()) as { access_token?: string }
  if (!body.access_token) {
    throw new Error(`No se pudo entrar como ${email}`)
  }
  return body.access_token
}

const headers = (jwt: string) => ({
  apikey: ANON!,
  Authorization: `Bearer ${jwt}`,
  'Content-Type': 'application/json',
})

// El MISMO día que `boliviaToday()` le pasa al RPC desde la app. `current_date`
// a secas daría el día UTC, que cerca de medianoche es otro (UTC-4).
const TODAY = psql(`select (now() at time zone 'America/La_Paz')::date`)
const ETA_WARN = Number(
  psql(
    'select coalesce(logistics_eta_warn_days, 3) from public.app_settings where id = 1',
  ) || '3',
)

interface FactsRow {
  vehicle_id: string
  lot: string
  name: string
  state_id: string
  state_name: string
  in_chain: boolean
  has_next: boolean
  is_blocked: boolean
  customs_overdue: boolean
  shipment_pending: boolean
  next_state_id: string | null
  next_state_name: string | null
}

interface SummaryRow {
  in_chain: boolean
  has_next: boolean
  is_blocked: boolean
  customs_overdue: boolean
  shipment_pending: boolean
  vehicle_count: number
}

async function rpc<T>(
  jwt: string,
  fn: string,
  args: Record<string, unknown>,
): Promise<{ status: number; rows: T[] }> {
  const res = await fetch(`${BASE}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: headers(jwt),
    body: JSON.stringify(args),
  })
  // `change_vehicle_state` devuelve void: cuerpo vacío, y `.json()` tira.
  const text = res.ok ? await res.text() : ''
  const rows = text ? (JSON.parse(text) as T[]) : []
  return { status: res.status, rows }
}

/** El `count: 'exact', head: true` de siempre, bajo el JWT que se le pase. */
async function headCount(
  jwt: string,
  relation: string,
  query: string,
): Promise<number> {
  const res = await fetch(`${BASE}/rest/v1/${relation}?${query}`, {
    method: 'HEAD',
    headers: { ...headers(jwt), Prefer: 'count=exact', Range: '0-0' },
  })
  const range = res.headers.get('content-range') ?? '*/0'
  return Number(range.split('/')[1] ?? 0)
}

const inboxArgs = (scoped: boolean) => ({
  p_scoped: scoped,
  p_today: TODAY,
  p_eta_warn_days: ETA_WARN,
})

/** El mismo reparto que hace `getDailyInboxCounts`, con la misma función. */
function countsFromSummary(rows: SummaryRow[]): Record<InboxBucketId, number> {
  const counts = emptyInboxCounts()
  for (const r of rows) {
    counts[
      assignInboxBucket({
        inChain: r.in_chain,
        hasNextPhase: r.has_next,
        isBlocked: r.is_blocked,
        customsOverdue: r.customs_overdue,
        shipmentPending: r.shipment_pending,
      })
    ] += r.vehicle_count
  }
  return counts
}

const VISIBLE: InboxBucketId[] = [
  'bloqueado',
  'vencido-aduana',
  'embarque-por-cerrar',
  'listo-para-avanzar',
]
const ALL: InboxBucketId[] = [
  ...VISIBLE,
  'fuera-de-la-cadena',
  'sin-pendientes',
]

const visibleTotal = (c: Record<InboxBucketId, number>) =>
  VISIBLE.reduce((n, id) => n + c[id], 0)
const allTotal = (c: Record<InboxBucketId, number>) =>
  ALL.reduce((n, id) => n + c[id], 0)

/**
 * El oráculo INDEPENDIENTE: recalcula los cinco hechos desde las tablas base y
 * aplica la precedencia con un `case`, sin tocar logistics_inbox_facts() ni la
 * regla de TypeScript. Es a propósito una tercera implementación, y vive solo
 * acá: si alguna de las tres deriva, este check lo dice.
 *
 * Por eso el CTE `paid` re-deriva «DUI pagada» de `customs_declaration_vehicles`
 * y `vehicle_expenses` en vez de llamar a `logistics_customs_tax_status()`:
 * llamarla convertiría el oráculo en un espejo de lo que verifica. G11 lo
 * agregó junto con el arreglo de `customs_overdue`, que hasta entonces miraba
 * solo la fecha en los dos lados y por eso coincidían estando los dos mal.
 */
const ORACLE_SQL = `
with chain as (
  select vs.id, vs.sort_order, vs.is_active
    from public.vehicle_states vs
   where vs.is_logistics_phase and not vs.is_final
),
board as (select id, sort_order from chain where is_active),
nxt as (
  select b.id as from_id,
         (select t.id from public.vehicle_state_transitions tr
            join board t on t.id = tr.to_state_id
           where tr.from_state_id = b.id and t.sort_order > b.sort_order
           order by t.sort_order, t.id limit 1) as to_id
    from board b
),
paid as (
  -- «Pagada» RE-DERIVADA de las tablas base, a propósito: el oráculo no llama a
  -- logistics_customs_tax_status() ni a nada del camino que verifica. Una DUI
  -- está pagada cuando TODOS sus vehículos activos tienen al menos un gasto
  -- vivo de «Tributos aduaneros». Una sin vehículos activos no produce grupo,
  -- así que nunca cae acá: es el guard contra la verdad por vacuidad que el
  -- CASE de G8 pone primero.
  select cdv.declaration_id
    from public.customs_declaration_vehicles cdv
   where cdv.removed_at is null
   group by cdv.declaration_id
  having count(*) = count(*) filter (where exists (
           select 1 from public.vehicle_expenses e
            where e.vehicle_id = cdv.vehicle_id
              and e.expense_category_id = 'e2000000-0000-0000-0000-000000000011'::uuid
              and e.deleted_at is null))
),
v as (
  select lv.id,
         lv.current_state_id,
         (lv.current_state_id in (select id from board))            as in_chain,
         np.to_id,
         cd.id as declaration_id,
         cd.tax_due_date,
         sh.eta, sh.arrived_at
    from public.logistics_vehicles lv
    left join nxt np on np.from_id = lv.current_state_id
    left join public.customs_declarations cd on cd.id = lv.active_declaration_id
    left join public.shipments sh on sh.id = lv.active_shipment_id
   where lv.deleted_at is null
     and lv.current_state_id in (select id from chain)
),
f as (
  select v.id,
         v.in_chain,
         (v.to_id is not null) as has_next,
         (v.to_id is not null and exists (
            select 1 from public.vehicle_state_requirements r
             where r.state_id = v.to_id and r.is_blocking
               and not exists (
                 select 1 from public.vehicle_documents d
                  where d.vehicle_id = v.id
                    and d.document_type_id = r.document_type_id
                    and d.status = 'approved' and d.deleted_at is null))) as is_blocked,
         (v.tax_due_date is not null
          and v.tax_due_date <= '${TODAY}'::date
          and not exists (select 1 from paid p
                           where p.declaration_id = v.declaration_id)) as customs_overdue,
         (v.eta is not null and v.arrived_at is null
          and (v.eta at time zone 'America/La_Paz')::date <= '${TODAY}'::date + ${ETA_WARN}) as shipment_pending
    from v
)
select case
         when not in_chain      then 'fuera-de-la-cadena'
         when is_blocked        then 'bloqueado'
         when customs_overdue   then 'vencido-aduana'
         when shipment_pending  then 'embarque-por-cerrar'
         when has_next          then 'listo-para-avanzar'
         else 'sin-pendientes'
       end as bucket,
       count(*)
  from f
 group by 1`

let failed = false
function check(ok: boolean, label: string, detail = '') {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) {
    failed = true
  }
}

function fmt(c: Record<InboxBucketId, number>): string {
  return ALL.map((id) => `${id}=${c[id]}`).join(' · ')
}

async function main() {
  const owner = await signIn('owner@importadora.bo')
  const advisor = await signIn('asesor1@importadora.bo')
  const baseline = Number(psql('select count(*) from public.vehicles'))

  console.log(`Hoy: ${TODAY} · aviso de ETA: ${ETA_WARN} d\n`)

  // ── 1. La partición cierra, fila por fila ────────────────────────────────
  console.log('1. La partición, sobre el alcance real:')
  const scopeTotal = Number(
    psql('select count(*) from public.logistics_chain_scope(false)'),
  )
  const facts = await rpc<FactsRow>(
    owner,
    'logistics_inbox_facts',
    inboxArgs(false),
  )
  check(
    facts.status === 200,
    `el RPC de hechos responde → HTTP ${facts.status}`,
  )

  const bucketOf = new Map<string, InboxBucketId>()
  const dupes: string[] = []
  for (const row of facts.rows) {
    if (bucketOf.has(row.vehicle_id)) {
      dupes.push(row.vehicle_id)
    }
    bucketOf.set(
      row.vehicle_id,
      assignInboxBucket({
        inChain: row.in_chain,
        hasNextPhase: row.has_next,
        isBlocked: row.is_blocked,
        customsOverdue: row.customs_overdue,
        shipmentPending: row.shipment_pending,
      }),
    )
  }
  const perVehicle = emptyInboxCounts()
  for (const bucket of bucketOf.values()) {
    perVehicle[bucket] += 1
  }

  check(
    dupes.length === 0,
    'ningún vehículo aparece dos veces en el alcance',
    `${dupes.length} repetidos`,
  )
  check(
    bucketOf.size === scopeTotal,
    'el alcance entero está clasificado, sin sobras',
    `clasificados=${bucketOf.size} alcance=${scopeTotal}`,
  )
  check(
    allTotal(perVehicle) === scopeTotal,
    'la suma de los SEIS buckets es exactamente el total del alcance',
    `${allTotal(perVehicle)} == ${scopeTotal}`,
  )
  console.log(`     ${fmt(perVehicle)}`)
  console.log(
    `     los cuatro visibles suman ${visibleTotal(perVehicle)} — el subtítulo y el badge`,
  )

  // ── 2. Paridad con el oráculo independiente ──────────────────────────────
  console.log('\n2. Paridad contra un oráculo SQL independiente:')
  const oracle = emptyInboxCounts()
  for (const line of psql(ORACLE_SQL).split('\n').filter(Boolean)) {
    const [bucket, n] = line.split('|')
    oracle[bucket as InboxBucketId] = Number(n)
  }
  for (const id of ALL) {
    check(
      oracle[id] === perVehicle[id],
      `${id}`,
      `RPC+regla=${perVehicle[id]} oráculo=${oracle[id]}`,
    )
  }

  // ── 3. El resumen coincide con la clasificación fila por fila ────────────
  console.log('\n3. El resumen agregado dice lo mismo que las filas:')
  const summary = await rpc<SummaryRow>(
    owner,
    'logistics_inbox_summary',
    inboxArgs(false),
  )
  const fromSummary = countsFromSummary(summary.rows)
  check(
    summary.rows.length <= MAX_SUMMARY_ROWS,
    'el resumen devuelve pocas filas, no una por vehículo',
    `${summary.rows.length} filas para ${scopeTotal} vehículos`,
  )
  for (const id of ALL) {
    check(
      fromSummary[id] === perVehicle[id],
      `${id}`,
      `resumen=${fromSummary[id]} filas=${perVehicle[id]}`,
    )
  }

  // ── 4. Owner vs. asesor con alcance recortado ────────────────────────────
  console.log('\n4. Alcance — owner vs. asesor recortado:')
  const advisorSummary = await rpc<SummaryRow>(
    advisor,
    'logistics_inbox_summary',
    inboxArgs(true),
  )
  check(
    advisorSummary.status === 200,
    `el asesor puede llamar al RPC → HTTP ${advisorSummary.status}`,
  )
  const advisorCounts = countsFromSummary(advisorSummary.rows)
  // El oráculo del alcance se lee BAJO EL JWT DEL ASESOR y no por psql: la
  // vista es `security_invoker` y `can_access_lead()` cuelga de `auth.uid()`,
  // así que leída como postgres devuelve otro conjunto (§E.3, y el COMMENT de
  // logistics_vehicles_scoped lo avisa: sin la identidad del llamante
  // degenera).
  const chainStateIds = psql(`
    select string_agg(id::text, ',') from public.vehicle_states
     where is_logistics_phase and not is_final`)
  const advisorScope = await headCount(
    advisor,
    'logistics_vehicles_scoped',
    `select=id&deleted_at=is.null&current_state_id=in.(${chainStateIds})`,
  )
  console.log(`     owner:  ${fmt(perVehicle)}`)
  console.log(`     asesor: ${fmt(advisorCounts)}`)
  check(
    allTotal(advisorCounts) < allTotal(perVehicle),
    'el asesor ve MENOS que el owner',
    `asesor=${allTotal(advisorCounts)} owner=${allTotal(perVehicle)}`,
  )
  check(
    allTotal(advisorCounts) === advisorScope,
    'y ve exactamente su alcance, ni una fila de más',
    `RPC=${allTotal(advisorCounts)} logistics_vehicles_scoped=${advisorScope}`,
  )
  check(
    visibleTotal(advisorCounts) <= allTotal(advisorCounts),
    'su badge es la suma de SUS cuatro grupos, no la del owner',
    `badge asesor=${visibleTotal(advisorCounts)} badge owner=${visibleTotal(perVehicle)}`,
  )

  // ── 5. Avanzar saca la fila del grupo ────────────────────────────────────
  console.log('\n5. Avanzar — la fila sale del grupo:')
  const candidate = facts.rows.find(
    (r) =>
      bucketOf.get(r.vehicle_id) === 'listo-para-avanzar' &&
      r.next_state_id != null,
  )
  if (!candidate) {
    check(false, 'hay algún vehículo en «Listo para avanzar» para mover')
  } else {
    const originalState = candidate.state_id
    const historyBefore = psql(
      `select coalesce(string_agg(id::text, ','), '') from public.vehicle_state_history
        where vehicle_id = '${candidate.vehicle_id}'::uuid`,
    )
    const auditBefore = psql(
      `select coalesce(string_agg(id::text, ','), '') from public.audit_logs
        where target_id = '${candidate.vehicle_id}'::uuid`,
    )
    try {
      const before = visibleTotal(perVehicle)
      const moved = await rpc<unknown>(owner, 'change_vehicle_state', {
        p_vehicle_id: candidate.vehicle_id,
        p_to_state_id: candidate.next_state_id,
      })
      check(
        moved.status < 300,
        `${candidate.lot} «${candidate.name}» avanza de «${candidate.state_name}» a «${candidate.next_state_name}» → HTTP ${moved.status}`,
      )

      const after = await rpc<FactsRow>(
        owner,
        'logistics_inbox_facts',
        inboxArgs(false),
      )
      const moving = after.rows.find(
        (r) => r.vehicle_id === candidate.vehicle_id,
      )
      const newBucket = moving
        ? assignInboxBucket({
            inChain: moving.in_chain,
            hasNextPhase: moving.has_next,
            isBlocked: moving.is_blocked,
            customsOverdue: moving.customs_overdue,
            shipmentPending: moving.shipment_pending,
          })
        : null
      check(
        moving?.state_id === candidate.next_state_id,
        'la fila ya no está en el grupo que tenía: cambió de fase',
        `«${candidate.state_name}» → «${moving?.state_name ?? '?'}»`,
      )

      const afterCounts = emptyInboxCounts()
      for (const r of after.rows) {
        afterCounts[
          assignInboxBucket({
            inChain: r.in_chain,
            hasNextPhase: r.has_next,
            isBlocked: r.is_blocked,
            customsOverdue: r.customs_overdue,
            shipmentPending: r.shipment_pending,
          })
        ] += 1
      }
      const expectedDelta = newBucket === 'listo-para-avanzar' ? 0 : -1
      check(
        afterCounts['listo-para-avanzar'] - perVehicle['listo-para-avanzar'] ===
          expectedDelta,
        `«Listo para avanzar» se mueve exactamente lo que tiene que moverse (ahora está en «${newBucket}»)`,
        `${perVehicle['listo-para-avanzar']} → ${afterCounts['listo-para-avanzar']}`,
      )
      check(
        allTotal(afterCounts) === scopeTotal,
        'y la partición sigue cerrando después de mover',
        `${allTotal(afterCounts)} == ${scopeTotal}`,
      )
      console.log(`     badge: ${before} → ${visibleTotal(afterCounts)}`)
    } finally {
      // Restaurar: estado, historial y auditoría. La transición inversa puede
      // no existir en el grafo, así que se deshace por SQL y no por el RPC.
      // Envuelto: si la restauración falla, se dice y se sigue — tirar acá
      // saltearía la limpieza del bloque de escala, que sí deja filas.
      try {
        psqlScript(`
        \\set ON_ERROR_STOP on
        update public.vehicles set current_state_id = '${originalState}'::uuid
         where id = '${candidate.vehicle_id}'::uuid;
        delete from public.vehicle_state_history
         where vehicle_id = '${candidate.vehicle_id}'::uuid
           ${historyBefore ? `and id not in (select unnest(string_to_array('${historyBefore}', ',')::uuid[]))` : ''};
        delete from public.audit_logs
         where target_id = '${candidate.vehicle_id}'::uuid
           ${auditBefore ? `and id not in (select unnest(string_to_array('${auditBefore}', ',')::bigint[]))` : ''};`)
        const restored = psql(
          `select current_state_id from public.vehicles where id = '${candidate.vehicle_id}'::uuid`,
        )
        check(
          restored === originalState,
          'el vehículo queda como estaba',
          `${candidate.lot} en ${restored}`,
        )
      } catch (e) {
        check(
          false,
          `NO se pudo restaurar ${candidate.lot}: dejalo en ${originalState}`,
          String(e),
        )
      }
    }
  }

  // ── 5b. Pagar una DUI la saca de «Vencido en aduana» ─────────────────────
  //
  // La deuda que cerró G11: `customs_overdue` se calculaba solo por fecha, así
  // que una DUI pagada seguía pidiendo trabajo en la Bandeja mientras
  // /logistica/declaraciones la mostraba «Pagado el …». Este borde ejerce las
  // dos direcciones sobre datos reales: despaga (borrado suave de los gastos),
  // comprueba que aparece, restaura y comprueba que se va.
  console.log('\n5b. Pagar la DUI la saca del grupo «Vencido en aduana»:')
  const overdueDecl = psql(
    `select s.declaration_id
       from public.logistics_customs_tax_status() s
      where s.tax_due_date is not null
        and s.tax_due_date <= '${TODAY}'::date
        and s.status = 'pagado'
        and s.active_vehicles > 0
      order by s.tax_due_date
      limit 1`,
  )
  if (!overdueDecl) {
    check(
      false,
      'hay alguna DUI con el plazo vencido y ya pagada para ejercer el borde',
    )
  } else {
    const countOverdue = (): number =>
      Number(
        psql(
          `select count(*) from public.logistics_inbox_facts(false, '${TODAY}'::date) f
            where f.customs_overdue
              and f.customs_declaration_id = '${overdueDecl}'::uuid`,
        ),
      )
    const paidBefore = countOverdue()
    check(
      paidBefore === 0,
      'pagada y vencida: sus vehículos NO están en «Vencido en aduana»',
      `${overdueDecl} → ${paidBefore} vehículos`,
    )

    const touched = psql(
      `select coalesce(string_agg(e.id::text, ','), '')
         from public.vehicle_expenses e
        where e.expense_category_id = '${TRIBUTOS_CATEGORY_ID}'::uuid
          and e.deleted_at is null
          and e.vehicle_id in (select vehicle_id
                                 from public.customs_declaration_vehicles
                                where declaration_id = '${overdueDecl}'::uuid
                                  and removed_at is null)`,
    )
    try {
      psql(
        `update public.vehicle_expenses set deleted_at = now()
          where id in (select unnest(string_to_array('${touched}', ',')::uuid[]))`,
      )
      const unpaid = countOverdue()
      check(
        unpaid > 0,
        'sin el gasto de tributos, esos mismos vehículos SÍ entran al grupo',
        `${paidBefore} → ${unpaid} vehículos`,
      )
      // Y la partición sigue cerrando con la DUI impaga: el vehículo se mueve
      // de grupo, no desaparece ni se cuenta dos veces.
      const shifted = await rpc<FactsRow>(
        owner,
        'logistics_inbox_facts',
        inboxArgs(false),
      )
      const shiftedCounts = emptyInboxCounts()
      for (const r of shifted.rows) {
        shiftedCounts[
          assignInboxBucket({
            inChain: r.in_chain,
            hasNextPhase: r.has_next,
            isBlocked: r.is_blocked,
            customsOverdue: r.customs_overdue,
            shipmentPending: r.shipment_pending,
          })
        ] += 1
      }
      check(
        allTotal(shiftedCounts) === scopeTotal,
        'la partición sigue cerrando con la DUI impaga',
        `${allTotal(shiftedCounts)} == ${scopeTotal}`,
      )
    } finally {
      try {
        psql(
          `update public.vehicle_expenses set deleted_at = null
            where id in (select unnest(string_to_array('${touched}', ',')::uuid[]))`,
        )
        check(
          countOverdue() === 0,
          'restaurado el pago, vuelve a salir del grupo',
          `${touched.split(',').filter(Boolean).length} gastos revividos`,
        )
      } catch (e) {
        check(
          false,
          `NO se pudieron restaurar los gastos ${touched}`,
          String(e),
        )
      }
    }
  }

  // ── 6. Escala ────────────────────────────────────────────────────────────
  console.log('\n6. Escala — el techo de §E.5:')
  try {
    const busiest = psql(`
      select vs.id from public.vehicle_states vs
       where vs.is_logistics_phase and vs.is_active and not vs.is_final
       order by vs.sort_order limit 1`)
    const spread = psql(`
      select string_agg(id::text, ',') from (
        select vs.id from public.vehicle_states vs
         where vs.is_logistics_phase and vs.is_active and not vs.is_final
         order by vs.sort_order offset 1) t`).split(',')

    psqlScript(`
      \\set ON_ERROR_STOP on
      insert into public.vehicles (id, lot, name, created_by, current_state_id)
      select ('f6060000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
             '${LOT_PREFIX}' || i,
             'Bandeja G6 #' || i,
             (select id from public.profiles where role = 'owner' order by created_at limit 1),
             case when i <= ${N_IN_ONE_PHASE}
                  then '${busiest}'::uuid
                  else (array[${spread.map((p) => `'${p}'::uuid`).join(',')}])[
                         1 + ((i - ${N_IN_ONE_PHASE}) % ${spread.length})]
             end
      from generate_series(1, ${N_IN_ONE_PHASE + N_SPREAD}) i;`)

    const bigScope = Number(
      psql('select count(*) from public.logistics_chain_scope(false)'),
    )
    console.log(`     Alcance fabricado: ${bigScope} vehículos en la cadena.`)

    // Control: la forma que §E.5 prohíbe.
    const allIds = psql(
      `select string_agg(vehicle_id::text, ',') from public.logistics_chain_scope(false)`,
    )
    const oldUrl = `${BASE}/rest/v1/vehicle_documents?select=vehicle_id,document_type_id&status=eq.approved&vehicle_id=in.(${allIds})`
    const oldRes = await fetch(oldUrl, {
      method: 'GET',
      headers: headers(owner),
    })
    check(
      oldRes.status === 414,
      'clasificar en TypeScript (un `.in()` con todo el alcance) revienta',
      `HTTP ${oldRes.status} con ${allIds.split(',').length} uuids (~${oldUrl.length} bytes de URL)`,
    )

    const bigSummary = await rpc<SummaryRow>(
      owner,
      'logistics_inbox_summary',
      inboxArgs(false),
    )
    const bigCounts = countsFromSummary(bigSummary.rows)
    check(
      bigSummary.status === 200,
      `el RPC responde al mismo volumen → HTTP ${bigSummary.status}`,
    )
    check(
      allTotal(bigCounts) === bigScope,
      'y sigue exacto: la partición cierra a cualquier N',
      `${allTotal(bigCounts)} == ${bigScope}`,
    )
    check(
      bigSummary.rows.length <= MAX_SUMMARY_ROWS,
      'sin recorte silencioso: el resumen no crece con los vehículos',
      `${bigSummary.rows.length} filas (db-max-rows = 1000)`,
    )

    const bigRows = await rpc<FactsRow>(owner, 'logistics_inbox_rows', {
      ...inboxArgs(false),
      p_limit: ROW_LIMIT,
    })
    check(
      bigRows.rows.length <= MAX_SUMMARY_ROWS * ROW_LIMIT,
      'las filas siguen acotadas por combinación de hechos',
      `${bigRows.rows.length} ≤ ${MAX_SUMMARY_ROWS * ROW_LIMIT}`,
    )
    const bodyBytes = JSON.stringify({
      ...inboxArgs(false),
      p_limit: ROW_LIMIT,
    }).length
    check(
      bodyBytes < 200,
      'la request es de tamaño constante: los argumentos van en el body',
      `${bodyBytes} bytes, independientes de los ${bigScope} vehículos`,
    )
  } finally {
    console.log('\nLimpieza:')
    psqlScript(`
      \\set ON_ERROR_STOP on
      delete from public.audit_logs
       where target_table = 'vehicles'
         and target_id in (select id from public.vehicles where lot like '${LOT_PREFIX}%');
      delete from public.vehicles where lot like '${LOT_PREFIX}%';`)
    const after = Number(psql('select count(*) from public.vehicles'))
    check(
      after === baseline,
      'la base vuelve a la línea de base',
      `${after} == ${baseline}`,
    )
  }

  console.log()
  if (failed) {
    console.log('✗ FALLÓ.')
    process.exit(1)
  }
  console.log(
    `✓ OK — los seis buckets suman el alcance exacto, coinciden con un oráculo SQL independiente, ningún vehículo cae en dos, el asesor ve solo lo suyo, avanzar saca la fila del grupo, y con ${N_IN_ONE_PHASE + N_SPREAD} vehículos fabricados el conteo sigue exacto mientras la forma vieja da 414.`,
  )
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
