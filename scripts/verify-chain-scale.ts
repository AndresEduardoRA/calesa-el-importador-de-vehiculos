/* eslint-disable no-console */
/**
 * verify-chain-scale — la prueba de que el 414 quedó cerrado, al peor caso real
 *
 * EL BUG QUE CIERRA. `getDocumentCoverage` listaba hasta
 * `COVERAGE_SCAN_LIMIT = 500` vehículos y después pedía sus documentos con
 * `.in('vehicle_id', <500 uuids>)`. Contra este stack (Kong 2.8.1 →
 * PostgREST) el techo está en la LÍNEA DE REQUEST: ~8 KiB del buffer de nginx
 * dentro de Kong, o sea **208 uuids pasan y 209 devuelven 414
 * Request-URI Too Large**. 500 uuids son ~18,5 KB. El tope de 500 era
 * inalcanzable —reventaba mucho antes— y el aviso `scanTruncated` que lo
 * acompañaba no podía dispararse nunca, porque el 414 llegaba primero.
 *
 * POR QUÉ NO ALCANZA CON UN TEST DE UNIDAD. El 414 no es una regla de
 * negocio: es una propiedad del transporte. Solo se ve mandando la request de
 * verdad, y solo se ve con volumen — la fase más cargada del seed tiene 26
 * vehículos, ~8× menos que el techo. Por eso este script **fabrica el
 * volumen**, manda las dos formas de request contra Kong, y limpia.
 *
 * SEIS COMPROBACIONES:
 *   1. Control — la forma VIEJA con N uuids en la URL tiene que dar 414. Sin
 *      esto el resto no demuestra nada: probaría que el camino nuevo anda a un
 *      volumen donde el viejo también andaba.
 *   2. Camino nuevo — el RPC (POST, argumentos en el body) tiene que dar 200 y
 *      contar EXACTO contra `count(*)` de la base, al mismo N.
 *   3. Sin recorte silencioso — `db-max-rows` es 1000; el RPC agrega en SQL,
 *      así que devuelve ≤13 filas por muchos vehículos que haya.
 *   4. Paridad TS↔SQL — el predicado de filtros ahora existe en los dos
 *      lados. Para varias combinaciones, el conteo por fase del RPC tiene que
 *      dar lo mismo que el `count: 'exact', head: true` por fase que ya hace
 *      `getLogisticsPhaseFolders`. Es la red contra la deriva, no el comentario.
 *   5. Alcance — owner vs. asesor: los conteos del asesor tienen que ser
 *      MENORES y coincidir exactamente con `logistics_vehicles_scoped` bajo su
 *      propio JWT. Ni una fila de más.
 *   6. La asimetría fila↔documento de §E.3 — `logistics_vehicles_scoped` tiene
 *      la rama `created_by = auth.uid()` y `can_access_vehicle_logistics()` no.
 *      Un vehículo en esa diferencia entraría en las filas del asesor y no en
 *      sus documentos, y contaría 0 aprobados sin decirlo. Hoy da 0; el assert
 *      lo fija ahí para que no crezca en silencio.
 *   7. `getAdminOperations` (Deuda abierta §2.1) — el mismo control/RPC de los
 *      checks 1-2, aplicado a SU propio path. Antes de 20260908130000 hacía
 *      CINCO `.in('vehicle_id', <200 uuids>)`; el más ancho de los cinco (el
 *      `select` con la relación anidada más larga) se mide, se confirma que
 *      HOY pasa a VEHICLE_SCAN_LIMIT = 200 pero por poco, y se ubica por
 *      bisección el N exacto en el que ese mismo path revienta con 414 —
 *      «revienta con crecimiento normal, sin aviso» dejar de ser una
 *      afirmación y pasar a ser un número. El camino nuevo
 *      (`logistics_admin_operations_facts`) se prueba al mismo volumen que el
 *      resto del script: responde 200, sus conteos y sus columnas (estado,
 *      documentos, embarque, declaración) coinciden con un oráculo SQL
 *      independiente, y el tamaño de la request no crece con el escaneo.
 *
 * Todo lo que inserta lleva `lot LIKE 'ZZ414-%'` y se borra en el `finally`,
 * incluidos los `audit_logs` que dispara el trigger de `vehicles`. El script
 * verifica que el conteo vuelve a la línea de base antes de salir.
 *
 * Uso:  pnpm verify:chain-scale
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const CONTAINER = process.env.DB_CONTAINER ?? 'supabase_db_ip'

/** Vehículos a fabricar. La fase más cargada del seed tiene 26 y el techo son
 *  208: hace falta pasarlo con holgura para que el control sea concluyente. */
const N_IN_ONE_PHASE = 1500
const N_SPREAD = 500

/**
 * Marca de lo fabricado. Va en el `lot` y no solo en un uuid porque es lo que
 * hace la limpieza trivial de escribir a mano si el proceso muere en el peor
 * momento:
 *
 *   delete from public.vehicles where lot like 'ZZ414-%';
 *
 * Los uuids también son deterministas (`f4140000-…`), por lo mismo.
 */
const LOT_PREFIX = 'ZZ414-'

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
  // Mismo guard que leak-guardrails-smoke.sh: este script ESCRIBE.
  console.error(`✗ ${BASE} no es local. Este script inserta filas: se aborta.`)
  process.exit(1)
}

async function signIn(email: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: ANON! },
    body: JSON.stringify({ email, password: 'password123' }),
  })
  const body = (await res.json()) as { access_token?: string; error?: string }
  if (!body.access_token) {
    throw new Error(`No se pudo entrar como ${email}: ${JSON.stringify(body)}`)
  }
  return body.access_token
}

const headers = (jwt: string) => ({
  apikey: ANON!,
  Authorization: `Bearer ${jwt}`,
})

interface SummaryRow {
  state_id: string | null
  vehicle_count: number
  blocked_count: number
  expected_docs: number
  approved_docs: number
}

async function chainSummary(
  jwt: string,
  args: Record<string, unknown> = {},
): Promise<{ status: number; rows: SummaryRow[] }> {
  const res = await fetch(`${BASE}/rest/v1/rpc/logistics_chain_summary`, {
    method: 'POST',
    headers: { ...headers(jwt), 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_scoped: false, ...args }),
  })
  const rows = res.ok ? ((await res.json()) as SummaryRow[]) : []
  return { status: res.status, rows }
}

/** El `count: 'exact', head: true` por fase que ya hace getLogisticsPhaseFolders. */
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

interface AdminOpsFactRow {
  vehicle_id: string
  current_state_id: string
  state_entered_at: string
  pending_docs_count: number
  approved_document_type_ids: string[]
  shipment_id: string | null
  shipment_reference: string | null
  shipment_status: string | null
  declaration_id: string | null
  declaration_dui_number: string | null
  total_in_phase: number
}

async function adminOperationsFacts(
  jwt: string,
  scanLimit: number,
): Promise<{ status: number; rows: AdminOpsFactRow[] }> {
  const res = await fetch(
    `${BASE}/rest/v1/rpc/logistics_admin_operations_facts`,
    {
      method: 'POST',
      headers: { ...headers(jwt), 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_scan_limit: scanLimit }),
    },
  )
  const rows = res.ok ? ((await res.json()) as AdminOpsFactRow[]) : []
  return { status: res.status, rows }
}

let failed = false
function check(ok: boolean, label: string, detail = '') {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) {
    failed = true
  }
}

async function main() {
  const busiestPhase = psql(`
    select vs.id from public.vehicle_states vs
     where vs.is_logistics_phase and vs.is_active and not vs.is_final
     order by vs.sort_order limit 1`)
  const spreadPhases = psql(`
    select string_agg(id::text, ',') from (
      select vs.id from public.vehicle_states vs
       where vs.is_logistics_phase and vs.is_active and not vs.is_final
       order by vs.sort_order offset 1) t`).split(',')

  const baseline = Number(psql(`select count(*) from public.vehicles`))
  console.log(`Línea de base: ${baseline} vehículos en la tabla.\n`)

  try {
    // ── Fabricar el volumen ────────────────────────────────────────────────
    psqlScript(`
      \\set ON_ERROR_STOP on
      insert into public.vehicles (id, lot, name, created_by, current_state_id)
      select ('f4140000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
             '${LOT_PREFIX}' || i,
             'Escala 414 #' || i,
             (select id from public.profiles where role = 'owner' order by created_at limit 1),
             case when i <= ${N_IN_ONE_PHASE}
                  then '${busiestPhase}'::uuid
                  else (array[${spreadPhases.map((p) => `'${p}'::uuid`).join(',')}])[
                         1 + ((i - ${N_IN_ONE_PHASE}) % ${spreadPhases.length})]
             end
      from generate_series(1, ${N_IN_ONE_PHASE + N_SPREAD}) i;`)

    const inPhase = Number(
      psql(`select count(*) from public.vehicles
             where current_state_id = '${busiestPhase}'::uuid and deleted_at is null`),
    )
    const inChain = Number(
      psql(`select count(*) from public.vehicles v
              join public.vehicle_states vs on vs.id = v.current_state_id
             where vs.is_logistics_phase and not vs.is_final and v.deleted_at is null`),
    )
    console.log(
      `Fabricados ${N_IN_ONE_PHASE + N_SPREAD}. Peor caso: ${inPhase} vehículos en UNA fase, ${inChain} en la cadena.\n`,
    )

    const owner = await signIn('owner@importadora.bo')
    const ids: string[] = psql(
      `select string_agg(id::text, ',') from public.vehicles
        where current_state_id = '${busiestPhase}'::uuid and deleted_at is null`,
    ).split(',')

    // ── 1. Control: la forma vieja tiene que reventar ───────────────────────
    console.log(
      '1. Control — `.in()` con la lista de ids en la URL (la forma vieja):',
    )
    const oldUrl = `${BASE}/rest/v1/vehicle_documents?select=vehicle_id,document_type_id&status=eq.approved&vehicle_id=in.(${ids.join(',')})`
    const oldRes = await fetch(oldUrl, { headers: headers(owner) })
    check(
      oldRes.status === 414,
      `${ids.length} uuids → HTTP ${oldRes.status}`,
      `${(oldUrl.length / 1024).toFixed(1)} KB de línea de request, servidor: ${oldRes.headers.get('server') ?? '?'}`,
    )
    // Dónde está el límite EXACTO, medido y no citado. El repo tiene tres
    // números para esto —207, 208 y 218— y ninguno explica al otro; la
    // aritmética de §E.5 ya sospechaba por qué: **el techo no se cuenta en
    // uuids sino en BYTES de la línea de request**, así que el uuid en el que
    // cae depende del largo del path, de los demás params y de si el cliente
    // percent-encodea los paréntesis y las comas. Fijar «209» en un assert
    // sería congelar folclore: cambiaría al renombrar una columna.
    const probeUrl = (n: number) =>
      `${BASE}/rest/v1/vehicle_documents?select=vehicle_id&vehicle_id=in.(${ids.slice(0, n).join(',')})`
    const lineLength = (url: string) => {
      const u = new URL(url)
      // Lo que cuenta nginx es `GET <path><query> HTTP/1.1`, no el host.
      return `GET ${u.pathname}${u.search} HTTP/1.1`.length
    }
    const passes = async (n: number) =>
      (await fetch(probeUrl(n), { headers: headers(owner) })).status === 200

    let lo = 1
    let hi = ids.length
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (await passes(mid)) {
        lo = mid
      } else {
        hi = mid
      }
    }
    const okBytes = lineLength(probeUrl(lo))
    const failBytes = lineLength(probeUrl(hi))
    check(
      !(await passes(hi)) && (await passes(lo)),
      `el límite cae entre ${lo} y ${hi} uuids`,
      `${okBytes} bytes pasan, ${failBytes} no`,
    )
    check(
      okBytes > 7_800 && okBytes < 8_400,
      'y es un límite de BYTES de la línea de request, no de uuids',
      `~8 KiB (${okBytes}), que es el buffer por defecto de nginx en Kong`,
    )
    check(
      hi < 500,
      'COVERAGE_SCAN_LIMIT = 500 era inalcanzable',
      `revienta en ${hi}, o sea a ${((hi / 500) * 100).toFixed(0)} % del tope que decía respetar`,
    )

    // ── 2. Camino nuevo ────────────────────────────────────────────────────
    console.log('\n2. Camino nuevo — el RPC, con el filtro en el body:')
    const { status, rows } = await chainSummary(owner)
    check(status === 200, `logistics_chain_summary → HTTP ${status}`)
    const phaseRow = rows.find((r) => r.state_id === busiestPhase)
    check(
      phaseRow?.vehicle_count === inPhase,
      `conteo de la fase con ${inPhase} vehículos`,
      `RPC=${phaseRow?.vehicle_count} BD=${inPhase}`,
    )
    const totalRpc = rows.reduce((n, r) => n + r.vehicle_count, 0)
    check(
      totalRpc === inChain,
      `total de la cadena`,
      `RPC=${totalRpc} BD=${inChain}`,
    )

    // ── 3. Sin recorte silencioso ──────────────────────────────────────────
    console.log('\n3. Sin recorte silencioso (db-max-rows = 1000):')
    check(
      rows.length <= 13,
      `el RPC devuelve ${rows.length} filas para ${inChain} vehículos`,
      'agrega en SQL, no trae filas por vehículo',
    )

    // ── 4. Paridad TS↔SQL ──────────────────────────────────────────────────
    console.log('\n4. Paridad TS↔SQL del predicado de filtros:')
    // `p_shipment_id` recibe una REFERENCIA de embarque desde 20261005190000 (no un id de
    // `shipments`): se toma una que exista de verdad en la cadena, en otro caso la comparación
    // sería 0 == 0 y no compararía nada.
    const sampleShipmentRef = psql(`
      select shipment_reference from public.logistics_vehicles
       where shipment_reference is not null and deleted_at is null
       order by shipment_reference limit 1`)
    check(
      sampleShipmentRef !== '',
      'hay una referencia de embarque en la seed para ejercer el filtro',
    )
    const combos: {
      name: string
      rpc: Record<string, unknown>
      rest: string
    }[] = [
      { name: 'sin filtros', rpc: {}, rest: '' },
      {
        name: 'q=Escala',
        rpc: { p_q: 'Escala' },
        rest: '&or=(name.ilike.*Escala*,lot.ilike.*Escala*,vin.ilike.*Escala*)',
      },
      // `dias` con 0 y no con 1: los vehículos fabricados acaban de entrar a su
      // fase, así que un umbral de 1 día daría 0 == 0 y no compararía nada.
      {
        name: 'dias>=0',
        rpc: { p_min_days: 0 },
        rest: `&state_entered_at=lte.${new Date().toISOString()}`,
      },
      {
        name: 'sin embarque',
        rpc: { p_shipment_id: 'none' },
        rest: '&shipment_reference=is.null',
      },
      // Sin distinguir mayúsculas ni espacios: el RPC recibe la referencia en minúsculas y con
      // espacios; PostgREST la compara con `ilike` (sin comodines: la referencia es literal).
      {
        name: 'embarque por referencia',
        rpc: { p_shipment_id: ` ${sampleShipmentRef.toLowerCase()} ` },
        rest: `&shipment_reference=ilike.${encodeURIComponent(sampleShipmentRef.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_'))}`,
      },
      {
        name: 'aforo verde',
        rpc: { p_aforo: ['green'] },
        rest: '&active_declaration_aforo=in.(green)',
      },
      {
        name: 'con docs por revisar',
        rpc: { p_pending_docs_only: true },
        rest: '&pending_docs_count=gt.0',
      },
    ]
    for (const combo of combos) {
      const summary = await chainSummary(owner, combo.rpc)
      const boardIds = psql(`
        select string_agg(id::text, ',') from public.vehicle_states
         where is_logistics_phase and is_active and not is_final`).split(',')
      let restTotal = 0
      for (const stateId of boardIds) {
        restTotal += await headCount(
          owner,
          'logistics_vehicles',
          `select=id&deleted_at=is.null&current_state_id=eq.${stateId}${combo.rest}`,
        )
      }
      const rpcTotal = summary.rows
        .filter((r) => r.state_id != null)
        .reduce((n, r) => n + r.vehicle_count, 0)
      check(
        rpcTotal === restTotal,
        `${combo.name}`,
        `RPC=${rpcTotal} PostgREST(por fase)=${restTotal}`,
      )
    }

    // ── 5. Alcance owner vs. asesor ────────────────────────────────────────
    console.log('\n5. Alcance — owner vs. asesor con alcance recortado:')
    const advisor = await signIn('asesor1@importadora.bo')
    const advisorSummary = await chainSummary(advisor, { p_scoped: true })
    const advisorTotal = advisorSummary.rows.reduce(
      (n, r) => n + r.vehicle_count,
      0,
    )
    const advisorScopedCount = await headCount(
      advisor,
      'logistics_vehicles_scoped',
      `select=id&deleted_at=is.null`,
    )
    const advisorInChain = await headCount(
      advisor,
      'logistics_vehicles_scoped',
      `select=id&deleted_at=is.null&current_state_id=in.(${psql(`
        select string_agg(id::text, ',') from public.vehicle_states
         where is_logistics_phase and not is_final`)})`,
    )
    check(
      advisorSummary.status === 200,
      `el asesor puede llamar al RPC → HTTP ${advisorSummary.status}`,
    )
    check(
      advisorTotal < totalRpc,
      'el asesor ve MENOS que el owner',
      `asesor=${advisorTotal} owner=${totalRpc}`,
    )
    check(
      advisorTotal === advisorInChain,
      'y ve exactamente su alcance, ni una fila de más',
      `RPC=${advisorTotal} logistics_vehicles_scoped=${advisorInChain} (total accesible: ${advisorScopedCount})`,
    )

    // ── 6. La asimetría fila↔documento de §E.3 ─────────────────────────────
    console.log('\n6. Asimetría fila↔documento (§E.3):')
    const divergence = Number(
      psql(`
        select count(*) from public.vehicles v
         where v.deleted_at is null
           and v.created_by = (select id from public.profiles where email = 'asesor1@importadora.bo')
           and not public.can_access_vehicle_logistics(v.id)`),
    )
    check(
      divergence === 0,
      'vehículos dentro de las filas del asesor pero fuera de sus documentos',
      `${divergence} (contarían 0 aprobados sin decirlo)`,
    )

    // ── 7. `getAdminOperations` (Deuda abierta §2.1) ────────────────────────
    console.log('\n7. `getAdminOperations` — su propio camino viejo, medido:')
    // VEHICLE_SCAN_LIMIT en dashboard/queries/admin-operations.ts. No se
    // importa desde ahí (es una const privada del módulo): se repite acá,
    // como ya hace este mismo script con el resto de los números medidos.
    const ADMIN_SCAN_LIMIT = 200

    const boardStateIds = psql(`
      select string_agg(id::text, ',') from public.vehicle_states
       where is_logistics_phase and is_active and not is_final`).split(',')

    // Los cinco `.in('vehicle_id', <ids>)` que hacía admin-operations.ts antes
    // de 20260908130000, reconstruidos con el MISMO `select` y los MISMOS
    // filtros — no una aproximación.
    const adminQueryShapes: {
      name: string
      build: (idsN: string) => string
    }[] = [
      {
        name: 'vehicle_state_history (última entrada a fase)',
        build: (idsN) =>
          `${BASE}/rest/v1/vehicle_state_history?select=vehicle_id,to_state_id,changed_at&vehicle_id=in.(${idsN})&to_state_id=in.(${boardStateIds.join(',')})&order=changed_at.desc`,
      },
      {
        name: 'vehicle_documents (pendientes)',
        build: (idsN) =>
          `${BASE}/rest/v1/vehicle_documents?select=vehicle_id&status=eq.uploaded&vehicle_id=in.(${idsN})&deleted_at=is.null`,
      },
      {
        name: 'vehicle_documents (aprobados)',
        build: (idsN) =>
          `${BASE}/rest/v1/vehicle_documents?select=vehicle_id,document_type_id&status=eq.approved&vehicle_id=in.(${idsN})&deleted_at=is.null`,
      },
      {
        name: 'shipment_vehicles (embarque activo)',
        build: (idsN) =>
          `${BASE}/rest/v1/shipment_vehicles?select=vehicle_id,shipment:shipments(id,reference,status,departure_at,eta,arrived_at)&vehicle_id=in.(${idsN})&removed_at=is.null`,
      },
      {
        name: 'customs_declaration_vehicles (declaración activa)',
        build: (idsN) =>
          `${BASE}/rest/v1/customs_declaration_vehicles?select=vehicle_id,declaration:customs_declarations(id,dui_number,aforo_channel,tax_due_date)&vehicle_id=in.(${idsN})&removed_at=is.null`,
      },
    ]
    const urlAt = (shape: (typeof adminQueryShapes)[number], n: number) =>
      shape.build(ids.slice(0, n).join(','))

    // 7a. A N = ADMIN_SCAN_LIMIT (el tope real de hoy): las cinco tienen que
    // pasar — «no está roto hoy» — y se mide cuán cerca del techo está cada
    // una, en vez de asumir el 92 % estimado en la Deuda abierta.
    console.log(`\n7a. Las cinco, a N = ${ADMIN_SCAN_LIMIT} (el tope de hoy):`)
    let widest = adminQueryShapes[0]!
    let widestBytes = 0
    for (const shape of adminQueryShapes) {
      const url = urlAt(shape, ADMIN_SCAN_LIMIT)
      const res = await fetch(url, { headers: headers(owner) })
      const bytes = lineLength(url)
      if (bytes > widestBytes) {
        widestBytes = bytes
        widest = shape
      }
      check(
        res.status === 200,
        shape.name,
        `HTTP ${res.status}, ${bytes} bytes (${((bytes / 8192) * 100).toFixed(0)} % de ~8 KiB)`,
      )
    }
    console.log(
      `   La más ancha: "${widest.name}" — ${widestBytes} bytes a N=${ADMIN_SCAN_LIMIT}.`,
    )

    // 7b. La más ancha, por bisección — mismo método que el check 1. Ubica el
    // N exacto en el que ESTA query (no la de getDocumentCoverage) revienta.
    console.log(
      '\n7b. Esa misma query, por bisección — ¿en qué N revienta de verdad?',
    )
    const adminPasses = async (n: number) =>
      (await fetch(urlAt(widest, n), { headers: headers(owner) })).status ===
      200

    let aLo = 1
    let aHi = ids.length
    while (aLo + 1 < aHi) {
      const mid = Math.floor((aLo + aHi) / 2)
      if (await adminPasses(mid)) {
        aLo = mid
      } else {
        aHi = mid
      }
    }
    const aOkBytes = lineLength(urlAt(widest, aLo))
    const aFailBytes = lineLength(urlAt(widest, aHi))
    check(
      !(await adminPasses(aHi)) && (await adminPasses(aLo)),
      `el límite de "${widest.name}" cae entre ${aLo} y ${aHi} uuids`,
      `${aOkBytes} bytes pasan, ${aFailBytes} no`,
    )
    check(
      aHi > ADMIN_SCAN_LIMIT,
      `ADMIN_SCAN_LIMIT = ${ADMIN_SCAN_LIMIT} sobrevive hoy`,
      `pero al ${((ADMIN_SCAN_LIMIT / aHi) * 100).toFixed(0)} % del techo real (${aHi} uuids) — «revienta con crecimiento normal, sin aviso» deja de ser una frase y pasa a ser este número`,
    )

    // 7c. Control a volumen fabricado: la misma query, con TODO lo fabricado
    // en la fase más cargada, tiene que dar 414 — es la prueba de que el
    // camino viejo no escala, no solo que está cerca del borde.
    console.log(
      '\n7c. Control — la misma query a volumen fabricado, tiene que reventar:',
    )
    const bigOldRes = await fetch(urlAt(widest, ids.length), {
      headers: headers(owner),
    })
    check(
      bigOldRes.status === 414,
      `"${widest.name}" con ${ids.length} uuids → HTTP ${bigOldRes.status}`,
      'si ADMIN_SCAN_LIMIT creciera a ese tamaño (o el filtro dejara pasar más), esta query rompía el panel del admin en silencio',
    )

    // 7d. Camino nuevo — el RPC, bien por encima del techo viejo (~206 uuids
    // de 7b). `p_scan_limit = 900` se queda corto de `busiestPhase` (1503)
    // A PROPÓSITO: PostgREST tiene su propio techo, `db-max-rows` (1000, la
    // misma cota que ya citan `logistics_document_task_rows` y
    // `logistics_inbox_rows`), y esta función devuelve UN RENGLÓN POR
    // VEHÍCULO —no agrega como esas dos—, así que es la primera de las cuatro
    // RPC que puede chocar contra esa cota. 900 prueba que el
    // camino nuevo aguanta ~4,4× el techo viejo sin error y sin recorte por
    // debajo de lo pedido; el escalón de 1000 se mide aparte, como techo
    // conocido y no como bug.
    console.log(
      '\n7d. Camino nuevo — logistics_admin_operations_facts(), bien por encima del techo viejo:',
    )
    const midScanLimit = 900
    const { status: midStatus, rows: midRows } = await adminOperationsFacts(
      owner,
      midScanLimit,
    )
    check(
      midStatus === 200,
      `HTTP ${midStatus}`,
      `p_scan_limit=${midScanLimit}`,
    )
    check(
      midRows.length === midScanLimit,
      `devuelve exactamente las ${midScanLimit} filas pedidas`,
      `RPC=${midRows.length} — ${(midScanLimit / 206).toFixed(1)}× el techo viejo (§7b) sin error`,
    )
    check(
      midRows.every((r) => r.current_state_id === busiestPhase),
      'todas de la fase fabricada (la más reciente por updated_at)',
    )
    check(
      midRows[0]?.total_in_phase === inChain,
      'total_in_phase sigue exacto aunque LIMIT recorte las filas — es un agregado aparte, no depende de cuántas filas vuelven',
      `RPC=${midRows[0]?.total_in_phase} BD=${inChain}`,
    )
    const midReqBody = JSON.stringify({ p_scan_limit: midScanLimit })
    check(
      midReqBody.length < 100,
      'la request es de tamaño constante: el argumento es un entero, no una lista de ids',
      `${midReqBody.length} bytes, independientes de los ${ids.length} vehículos fabricados`,
    )

    // 7d-bis. El techo NUEVO, documentado y no confundido con un bug: por
    // encima de `db-max-rows` PostgREST corta el conjunto de filas sin dar
    // error — igual que le pasaría a CUALQUIER función que devuelva un
    // renglón por vehículo, no una particularidad de esta. Es mucho más alto
    // (1000) y mucho más visible (una GUC de Postgres, no un buffer de nginx
    // adivinado por bisección) que el ~206 de §7b, así que no hace falta
    // cerrarlo en esta tanda — se dimensiona igual que §2.2-§2.4.
    console.log(
      '\n7d-bis. Por encima de 1000, PostgREST corta con db-max-rows (techo nuevo, no un bug):',
    )
    const overCapLimit = inChain + 10
    const { status: overCapStatus, rows: overCapRows } =
      await adminOperationsFacts(owner, overCapLimit)
    check(
      overCapStatus === 200,
      `p_scan_limit=${overCapLimit} (> db-max-rows) sigue dando HTTP ${overCapStatus}, nunca 414`,
    )
    check(
      overCapRows.length === 1000,
      'PostgREST corta en 1000 filas exactas, sin error',
      `RPC=${overCapRows.length}`,
    )
    check(
      overCapRows[0]?.total_in_phase === inChain,
      'y total_in_phase SIGUE diciendo la verdad (2053), así que scanTruncated no miente aunque PostgREST haya recortado más de lo pedido',
      `RPC=${overCapRows[0]?.total_in_phase} BD=${inChain}`,
    )
  } finally {
    // ── Limpieza ───────────────────────────────────────────────────────────
    console.log('\nLimpieza:')
    psqlScript(`
      \\set ON_ERROR_STOP on
      delete from public.audit_logs
       where target_table = 'vehicles'
         and target_id in (select id from public.vehicles where lot like '${LOT_PREFIX}%');
      delete from public.vehicles where lot like '${LOT_PREFIX}%';`)
    const after = Number(psql(`select count(*) from public.vehicles`))
    check(
      after === baseline,
      'la base vuelve a la línea de base',
      `${after} == ${baseline}`,
    )
  }

  // ── 7e. Paridad contra un oráculo SQL, sobre un vehículo real ─────────────
  // A propósito DESPUÉS de la limpieza: con los 2000 fabricados todavía en la
  // base, cualquier `p_scan_limit` alcanzable queda dominado por ellos (son
  // más recientes por `updated_at`) y un vehículo real del seed no entra en
  // ningún `p_scan_limit` razonable. Sin fabricados, el escaneo por defecto
  // (200) cubre sobrado los ~53 vehículos reales de la cadena.
  console.log(
    '\n7e. Paridad contra un oráculo SQL, sobre un vehículo real (post-limpieza):',
  )
  const sampleVehicleId = psql(`
    select v.id from public.vehicles v
     join public.vehicle_states vs on vs.id = v.current_state_id
     join public.shipment_vehicles sv
       on sv.vehicle_id = v.id and sv.removed_at is null
    where vs.is_logistics_phase and vs.is_active and not vs.is_final
      and exists (
        select 1 from public.vehicle_documents vd
         where vd.vehicle_id = v.id and vd.status = 'approved' and vd.deleted_at is null)
    order by v.id
    limit 1`)
  const oracle = psqlScript(`
    \\set ON_ERROR_STOP on
    select
      coalesce(h.changed_at, v.created_at)::text as state_entered_at,
      (select count(*) from public.vehicle_documents vd
        where vd.vehicle_id = v.id and vd.status = 'uploaded' and vd.deleted_at is null) as pending_docs_count,
      (select count(distinct vd.document_type_id) from public.vehicle_documents vd
        where vd.vehicle_id = v.id and vd.status = 'approved' and vd.deleted_at is null) as approved_types_count,
      sv.shipment_id::text as shipment_id,
      coalesce(cv.declaration_id::text, '') as declaration_id
    from public.vehicles v
    left join lateral (
      select hh.changed_at from public.vehicle_state_history hh
       where hh.vehicle_id = v.id and hh.to_state_id = v.current_state_id
       order by hh.changed_at desc limit 1) h on true
    left join lateral (
      select ssv.shipment_id from public.shipment_vehicles ssv
       where ssv.vehicle_id = v.id and ssv.removed_at is null limit 1) sv on true
    left join lateral (
      select ccv.declaration_id from public.customs_declaration_vehicles ccv
       where ccv.vehicle_id = v.id and ccv.removed_at is null limit 1) cv on true
    where v.id = '${sampleVehicleId}'::uuid;`)
  const [
    oracleStateEnteredAt,
    oraclePendingDocs,
    oracleApprovedTypesCount,
    oracleShipmentId,
    oracleDeclarationId,
  ] = oracle.split('|')
  const { rows: sampleRows } = await adminOperationsFacts(
    await signIn('owner@importadora.bo'),
    200,
  )
  const sampleRow = sampleRows.find((r) => r.vehicle_id === sampleVehicleId)
  check(
    sampleRow != null,
    `el vehículo de muestra (${sampleVehicleId}) aparece en el RPC`,
  )
  check(
    // Mismo instante, dos formatos de texto: PostgREST serializa ISO
    // (`T…+00:00`) y `psql -At` da el formato nativo de Postgres
    // (`… +00`) — se comparan como fecha, no como string.
    sampleRow?.state_entered_at != null &&
      oracleStateEnteredAt != null &&
      new Date(sampleRow.state_entered_at).getTime() ===
        new Date(oracleStateEnteredAt).getTime(),
    'state_entered_at coincide con el oráculo',
    `RPC=${sampleRow?.state_entered_at} oráculo=${oracleStateEnteredAt}`,
  )
  check(
    String(sampleRow?.pending_docs_count) === oraclePendingDocs,
    'pending_docs_count coincide',
    `RPC=${sampleRow?.pending_docs_count} oráculo=${oraclePendingDocs}`,
  )
  check(
    String(sampleRow?.approved_document_type_ids.length) ===
      oracleApprovedTypesCount,
    'la cantidad de tipos de documento aprobados coincide',
    `RPC=${sampleRow?.approved_document_type_ids.length} oráculo=${oracleApprovedTypesCount}`,
  )
  check(
    sampleRow?.shipment_id === oracleShipmentId,
    'shipment_id (embarque activo) coincide',
    `RPC=${sampleRow?.shipment_id} oráculo=${oracleShipmentId}`,
  )
  check(
    (sampleRow?.declaration_id ?? '') === oracleDeclarationId,
    'declaration_id (declaración activa) coincide',
    `RPC=${sampleRow?.declaration_id} oráculo=${oracleDeclarationId}`,
  )

  console.log()
  if (failed) {
    console.log('✗ FALLÓ.')
    process.exit(1)
  }
  console.log(
    `✓ OK — con ${N_IN_ONE_PHASE} vehículos en UNA fase, la forma vieja revienta con 414 y el RPC responde exacto. El conteo por fase coincide con el de PostgREST en ${'6'} combinaciones de filtros, el asesor ve solo su alcance, y el camino viejo de getAdminOperations (§2.1) revienta al mismo volumen mientras logistics_admin_operations_facts() responde exacto contra un oráculo SQL.`,
  )
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
