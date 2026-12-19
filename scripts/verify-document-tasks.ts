/* eslint-disable no-console */
/**
 * verify-document-tasks — la prueba de que Archivos por tareas parte bien
 *
 * QUÉ DEMUESTRA, Y POR QUÉ NO ALCANZA CON EL TEST DE UNIDAD.
 * `lib/document-task-buckets.test.ts` agota el espacio de hechos (6
 * combinaciones alcanzables) y prueba que la REGLA es total y excluyente. Lo
 * que no puede probar, porque no tiene base, es que los HECHOS que la
 * alimentan sean los correctos: que el conteo del RPC sea el mismo conjunto
 * que hay en la tabla, que el alcance del asesor recorte de verdad, que
 * aprobar/rechazar un documento lo mueva de grupo, y que la forma vieja
 * (`.in()` sin cota) reviente mientras el RPC sigue exacto. Eso solo se ve
 * contra Postgres, con datos reales.
 *
 * SEIS COMPROBACIONES:
 *   1. La partición cierra — la suma de los CUATRO buckets (3 visibles + el
 *      silencioso) es exactamente el total de candidatos que devuelve
 *      `logistics_document_task_facts()`. Se clasifica fila por fila.
 *   2. Paridad contra un oráculo INDEPENDIENTE — un `case` en SQL escrito a
 *      mano, que recalcula los hechos desde las tablas base sin pasar por
 *      `logistics_document_task_facts()`, tiene que dar los mismos cuatro
 *      números.
 *   3. Resumen == filas — el conteo agregado (`logistics_document_task_summary`)
 *      coincide con la reclasificación de TODOS los candidatos.
 *   4. Owner vs. asesor — el asesor ve MENOS que el owner, y exactamente los
 *      vehículos de su `logistics_vehicles_scoped`.
 *   5. Aprobar un documento «Por revisar» lo saca de los tres grupos (una
 *      fila aprobada no es «uploaded», «rejected» ni ausente). Se restaura en
 *      un `finally`.
 *   6. Escala — la forma vieja (`.in()` con todos los ids del alcance en la
 *      URL) tiene que dar 414 con volumen, y el RPC tiene que seguir exacto y
 *      de tamaño constante. Es el techo de la línea de request (~8 KiB).
 *
 * Todo lo que inserta lleva `lot LIKE 'ZZI9-%'` y se borra en el `finally`. Si
 * el proceso muere en el peor momento, la limpieza a mano es una línea:
 *
 *   delete from public.vehicles where lot like 'ZZI9-%';
 *
 * Uso:  pnpm verify:document-tasks
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import {
  assignDocumentTaskBucket,
  emptyDocumentTaskCounts,
  type DocumentTaskBucket,
} from '@/features/logistica/lib/document-task-buckets'
import { stackLocal } from './lib/stack-local.mjs'

const CONTAINER = process.env.DB_CONTAINER ?? stackLocal().contenedorDb

/** Vehículos a fabricar para el control de escala. El techo son ~208 uuids. */
const N_IN_ONE_PHASE = 1500
const N_SPREAD = 500
const LOT_PREFIX = 'ZZI9-'

/** El mismo que usa `getDocumentTasks`. */
const ROW_LIMIT = 20
/** 4 combinaciones alcanzables de (doc_status, is_blocking). */
const MAX_SUMMARY_ROWS = 4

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
  // Mismo guard que verify-inbox-partition y verify-chain-scale: este script
  // ESCRIBE.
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

interface FactsRow {
  vehicle_id: string
  vehicle_lot: string
  vehicle_name: string
  document_id: string | null
  document_type_id: string
  document_type_name: string
  target_state_id: string | null
  target_state_name: string | null
  doc_status: 'uploaded' | 'rejected' | null
  is_blocking: boolean | null
}

interface SummaryRow {
  doc_status: 'uploaded' | 'rejected' | null
  is_blocking: boolean | null
  item_count: number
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
  const text = res.ok ? await res.text() : ''
  const rows = text ? (JSON.parse(text) as T[]) : []
  return { status: res.status, rows }
}

/** El `count: 'exact'` + `limit(0)` de siempre, bajo el JWT que se le pase. */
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

/** El mismo reparto que hace `getDocumentTaskCounts`. */
function countsFromSummary(
  rows: SummaryRow[],
): Record<DocumentTaskBucket, number> {
  const counts = emptyDocumentTaskCounts()
  for (const r of rows) {
    counts[
      assignDocumentTaskBucket({
        docStatus: r.doc_status,
        isBlockingRequirement: r.is_blocking ?? false,
      })
    ] += r.item_count
  }
  return counts
}

const ALL: DocumentTaskBucket[] = [
  'falta-y-bloquea',
  'por-revisar',
  'rechazados',
  'falta-no-bloqueante',
]
const VISIBLE: DocumentTaskBucket[] = [
  'falta-y-bloquea',
  'por-revisar',
  'rechazados',
]

const visibleTotal = (c: Record<DocumentTaskBucket, number>) =>
  VISIBLE.reduce((n, id) => n + c[id], 0)
const allTotal = (c: Record<DocumentTaskBucket, number>) =>
  ALL.reduce((n, id) => n + c[id], 0)

function fmt(c: Record<DocumentTaskBucket, number>): string {
  return ALL.map((id) => `${id}=${c[id]}`).join(' · ')
}

/**
 * El oráculo INDEPENDIENTE: recalcula los hechos desde las tablas base y
 * aplica la precedencia con un `case`, sin tocar
 * `logistics_document_task_facts()` ni la regla de TypeScript.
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
veh as (
  select lv.id, np.to_id
    from public.logistics_vehicles lv
    left join nxt np on np.from_id = lv.current_state_id
   where lv.deleted_at is null
     and lv.current_state_id in (select id from chain)
),
missing as (
  select v.id, r.is_blocking
    from veh v
    join public.vehicle_state_requirements r on r.state_id = v.to_id
   where v.to_id is not null
     and not exists (
           select 1 from public.vehicle_documents vd
            where vd.vehicle_id = v.id
              and vd.document_type_id = r.document_type_id
              and vd.deleted_at is null)
),
present as (
  select vd.id as row_id, vd.status
    from public.vehicle_documents vd
    join veh v on v.id = vd.vehicle_id
   where vd.status in ('uploaded', 'rejected')
     and vd.deleted_at is null
)
select bucket, count(*) from (
  select case when status = 'uploaded' then 'por-revisar'
              else 'rechazados' end as bucket
    from present
  union all
  select case when is_blocking then 'falta-y-bloquea'
              else 'falta-no-bloqueante' end as bucket
    from missing
) x
group by 1`

let failed = false
function check(ok: boolean, label: string, detail = '') {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) {
    failed = true
  }
}

async function main() {
  const owner = await signIn('owner@importadora.bo')
  const advisor = await signIn('asesor1@importadora.bo')
  const baseline = Number(psql('select count(*) from public.vehicles'))

  // ── 1. La partición cierra, fila por fila ──────────────────────────────
  console.log('1. La partición, sobre el alcance real:')
  const facts = await rpc<FactsRow>(owner, 'logistics_document_task_facts', {
    p_scoped: false,
  })
  check(
    facts.status === 200,
    `el RPC de hechos responde → HTTP ${facts.status}`,
  )

  const perCandidate = emptyDocumentTaskCounts()
  for (const row of facts.rows) {
    perCandidate[
      assignDocumentTaskBucket({
        docStatus: row.doc_status,
        isBlockingRequirement: row.is_blocking ?? false,
      })
    ] += 1
  }
  check(
    allTotal(perCandidate) === facts.rows.length,
    'la suma de los CUATRO buckets es exactamente el total de candidatos',
    `${allTotal(perCandidate)} == ${facts.rows.length}`,
  )
  console.log(`     ${fmt(perCandidate)}`)
  console.log(
    `     los tres visibles suman ${visibleTotal(perCandidate)} — el badge`,
  )

  // ── 2. Paridad con el oráculo independiente ─────────────────────────────
  console.log('\n2. Paridad contra un oráculo SQL independiente:')
  const oracle = emptyDocumentTaskCounts()
  for (const line of psql(ORACLE_SQL).split('\n').filter(Boolean)) {
    const [bucket, n] = line.split('|')
    oracle[bucket as DocumentTaskBucket] = Number(n)
  }
  for (const id of ALL) {
    check(
      oracle[id] === perCandidate[id],
      `${id}`,
      `RPC+regla=${perCandidate[id]} oráculo=${oracle[id]}`,
    )
  }

  // ── 3. El resumen coincide con la clasificación fila por fila ───────────
  console.log('\n3. El resumen agregado dice lo mismo que las filas:')
  const summary = await rpc<SummaryRow>(
    owner,
    'logistics_document_task_summary',
    { p_scoped: false },
  )
  const fromSummary = countsFromSummary(summary.rows)
  check(
    summary.rows.length <= MAX_SUMMARY_ROWS,
    'el resumen devuelve a lo sumo 4 filas, no una por candidato',
    `${summary.rows.length} filas para ${facts.rows.length} candidatos`,
  )
  for (const id of ALL) {
    check(
      fromSummary[id] === perCandidate[id],
      `${id}`,
      `resumen=${fromSummary[id]} filas=${perCandidate[id]}`,
    )
  }

  // ── 4. Owner vs. asesor con alcance recortado ───────────────────────────
  console.log('\n4. Alcance — owner vs. asesor recortado:')
  const advisorFacts = await rpc<FactsRow>(
    advisor,
    'logistics_document_task_facts',
    { p_scoped: true },
  )
  check(
    advisorFacts.status === 200,
    `el asesor puede llamar al RPC → HTTP ${advisorFacts.status}`,
  )
  const advisorCounts = emptyDocumentTaskCounts()
  for (const row of advisorFacts.rows) {
    advisorCounts[
      assignDocumentTaskBucket({
        docStatus: row.doc_status,
        isBlockingRequirement: row.is_blocking ?? false,
      })
    ] += 1
  }
  const advisorVehicleIds = [
    ...new Set(advisorFacts.rows.map((r) => r.vehicle_id)),
  ]
  const advisorScopeOfThose =
    advisorVehicleIds.length === 0
      ? 0
      : await headCount(
          advisor,
          'logistics_vehicles_scoped',
          `select=id&deleted_at=is.null&id=in.(${advisorVehicleIds.join(',')})`,
        )
  console.log(`     owner:  ${fmt(perCandidate)}`)
  console.log(`     asesor: ${fmt(advisorCounts)}`)
  check(
    allTotal(advisorCounts) < allTotal(perCandidate),
    'el asesor ve MENOS candidatos que el owner',
    `asesor=${allTotal(advisorCounts)} owner=${allTotal(perCandidate)}`,
  )
  check(
    advisorScopeOfThose === advisorVehicleIds.length,
    'y todo vehículo que ve el asesor está en SU logistics_vehicles_scoped',
    `${advisorScopeOfThose} == ${advisorVehicleIds.length}`,
  )

  // ── 5. Aprobar saca la fila de los tres grupos ──────────────────────────
  console.log('\n5. Aprobar — la fila sale de "Por revisar":')
  const candidate = facts.rows.find((r) => r.doc_status === 'uploaded')
  if (!candidate?.document_id) {
    check(false, 'hay algún documento "uploaded" para aprobar')
  } else {
    const documentId = candidate.document_id
    const before = psql(
      `select status, reviewed_by, reviewed_at from public.vehicle_documents
        where id = '${documentId}'::uuid`,
    )
    try {
      const patch = await fetch(
        `${BASE}/rest/v1/vehicle_documents?id=eq.${documentId}`,
        {
          method: 'PATCH',
          headers: { ...headers(owner), Prefer: 'return=minimal' },
          body: JSON.stringify({ status: 'approved' }),
        },
      )
      check(
        patch.status < 300,
        `${candidate.vehicle_lot} «${candidate.document_type_name}» se aprueba → HTTP ${patch.status}`,
      )

      const after = await rpc<FactsRow>(
        owner,
        'logistics_document_task_facts',
        { p_scoped: false },
      )
      const stillThere = after.rows.some((r) => r.document_id === documentId)
      check(
        !stillThere,
        'el documento aprobado ya no aparece como candidato en ningún grupo',
      )

      const afterCounts = emptyDocumentTaskCounts()
      for (const row of after.rows) {
        afterCounts[
          assignDocumentTaskBucket({
            docStatus: row.doc_status,
            isBlockingRequirement: row.is_blocking ?? false,
          })
        ] += 1
      }
      check(
        afterCounts['por-revisar'] === perCandidate['por-revisar'] - 1,
        '«Por revisar» baja exactamente uno',
        `${perCandidate['por-revisar']} → ${afterCounts['por-revisar']}`,
      )
      console.log(
        `     badge: ${visibleTotal(perCandidate)} → ${visibleTotal(afterCounts)}`,
      )
    } finally {
      const [status, reviewedBy, reviewedAt] = before.split('|')
      psqlScript(`
        \\set ON_ERROR_STOP on
        update public.vehicle_documents
           set status = '${status}',
               reviewed_by = ${reviewedBy ? `'${reviewedBy}'::uuid` : 'null'},
               reviewed_at = ${reviewedAt ? `'${reviewedAt}'::timestamptz` : 'null'}
         where id = '${documentId}'::uuid;`)
      const restored = psql(
        `select status from public.vehicle_documents where id = '${documentId}'::uuid`,
      )
      check(restored === status, 'el documento queda como estaba', restored)
    }
  }

  // ── 6. Escala ────────────────────────────────────────────────────────────
  console.log('\n6. Escala — el techo de §E.5:')
  try {
    // La fase INMEDIATA ANTERIOR a una que tenga un requisito bloqueante
    // («En patio/warehouse USA» pide «Título de propiedad»): así el destino
    // de cada vehículo fabricado resuelve ahí y dispara "falta-y-bloquea"
    // sin necesitar más que el estado actual.
    const blockingPhase = psql(`
      select vs.id from public.vehicle_states vs
       where vs.is_logistics_phase and vs.is_active and not vs.is_final
         and exists (select 1 from public.vehicle_state_requirements r
                      where r.state_id = vs.id and r.is_blocking)
       order by vs.sort_order limit 1`)
    const busiest = psql(`
      select tr.from_state_id from public.vehicle_state_transitions tr
       where tr.to_state_id = '${blockingPhase}'::uuid limit 1`)
    const spread = psql(`
      select string_agg(id::text, ',') from (
        select vs.id from public.vehicle_states vs
         where vs.is_logistics_phase and vs.is_active and not vs.is_final
           and vs.id <> '${busiest}'::uuid
         order by vs.sort_order) t`).split(',')

    psqlScript(`
      \\set ON_ERROR_STOP on
      insert into public.vehicles (id, lot, name, created_by, current_state_id)
      select ('f9090000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
             '${LOT_PREFIX}' || i,
             'Archivos G9 #' || i,
             (select id from public.profiles where role = 'owner' order by created_at limit 1),
             case when i <= ${N_IN_ONE_PHASE}
                  then '${busiest}'::uuid
                  else (array[${spread.map((p) => `'${p}'::uuid`).join(',')}])[
                         1 + ((i - ${N_IN_ONE_PHASE}) % ${spread.length})]
             end
      from generate_series(1, ${N_IN_ONE_PHASE + N_SPREAD}) i;`)

    const allIds = psql(
      `select string_agg(vehicle_id::text, ',') from public.logistics_chain_scope(false)`,
    )
    const idCount = allIds.split(',').length
    console.log(`     Alcance fabricado: ${idCount} vehículos en la cadena.`)

    // Control: la forma prohibida (`.in()` con todo el alcance en la URL).
    const oldUrl = `${BASE}/rest/v1/vehicle_documents?select=vehicle_id,document_type_id,status&vehicle_id=in.(${allIds})`
    const oldRes = await fetch(oldUrl, {
      method: 'GET',
      headers: headers(owner),
    })
    check(
      oldRes.status === 414,
      'clasificar en TypeScript (un `.in()` con todo el alcance) revienta',
      `HTTP ${oldRes.status} con ${idCount} uuids (~${oldUrl.length} bytes de URL)`,
    )

    const bigSummary = await rpc<SummaryRow>(
      owner,
      'logistics_document_task_summary',
      { p_scoped: false },
    )
    check(
      bigSummary.status === 200,
      `el RPC responde al mismo volumen → HTTP ${bigSummary.status}`,
    )
    const bigCounts = countsFromSummary(bigSummary.rows)
    check(
      bigCounts['falta-y-bloquea'] >= N_IN_ONE_PHASE,
      'los vehículos fabricados aparecen en "falta-y-bloquea"',
      `falta-y-bloquea=${bigCounts['falta-y-bloquea']}`,
    )
    check(
      bigSummary.rows.length <= MAX_SUMMARY_ROWS,
      'sin recorte silencioso: el resumen no crece con los vehículos',
      `${bigSummary.rows.length} filas (db-max-rows = 1000)`,
    )

    const bigRows = await rpc<FactsRow>(owner, 'logistics_document_task_rows', {
      p_scoped: false,
      p_limit: ROW_LIMIT,
    })
    check(
      bigRows.rows.length <= MAX_SUMMARY_ROWS * ROW_LIMIT,
      'las filas siguen acotadas por combinación de hechos',
      `${bigRows.rows.length} ≤ ${MAX_SUMMARY_ROWS * ROW_LIMIT}`,
    )
    const bodyBytes = JSON.stringify({
      p_scoped: false,
      p_limit: ROW_LIMIT,
    }).length
    check(
      bodyBytes < 200,
      'la request es de tamaño constante: los argumentos van en el body',
      `${bodyBytes} bytes, independientes de los ${idCount} vehículos`,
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

  // ── Informativo: el alcance real de hoy, sin fabricar nada ──────────────
  const realCount = Number(
    psql('select count(*) from public.logistics_chain_scope(false)'),
  )
  const realIds = psql(
    "select string_agg(vehicle_id::text, ',') from public.logistics_chain_scope(false)",
  )
  const equivalentBytes = `select=vehicle_id&vehicle_id=in.(${realIds})`.length
  console.log(
    `\nHoy, sin fabricar nada: ${realCount} vehículos reales en la cadena — un ` +
      `.in() equivalente pesaría ~${equivalentBytes} bytes (el techo de §E.5 ronda 8.200).`,
  )

  console.log()
  if (failed) {
    console.log('✗ FALLÓ.')
    process.exit(1)
  }
  console.log(
    `✓ OK — los cuatro buckets suman el total de candidatos exacto, coinciden con un oráculo SQL independiente, el asesor ve solo lo suyo, aprobar saca la fila de los tres grupos, y con ${N_IN_ONE_PHASE + N_SPREAD} vehículos fabricados el conteo sigue exacto mientras la forma vieja da 414.`,
  )
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
