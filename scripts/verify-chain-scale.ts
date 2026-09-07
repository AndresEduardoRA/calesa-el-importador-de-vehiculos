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
        rest: '&active_shipment_id=is.null',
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

  console.log()
  if (failed) {
    console.log('✗ FALLÓ.')
    process.exit(1)
  }
  console.log(
    `✓ OK — con ${N_IN_ONE_PHASE} vehículos en UNA fase, la forma vieja revienta con 414 y el RPC responde exacto. El conteo por fase coincide con el de PostgREST en ${'6'} combinaciones de filtros, y el asesor ve solo su alcance.`,
  )
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
