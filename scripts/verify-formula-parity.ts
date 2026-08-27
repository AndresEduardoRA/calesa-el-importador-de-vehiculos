/* eslint-disable no-console */
/**
 * verify-formula-parity — ningún número se mueve al pasar los tres motores de
 * `app_settings` a `quote_formula_versions`.
 *
 * Se corre con el envoltorio `scripts/verify-formula-parity.sh`, que resuelve
 * el alias `@/` y el contenedor de la base. Ver ese archivo para el uso.
 *
 * POR QUÉ NO ALCANZA CON COMPARAR CONTRA LAS COLUMNAS `computed_*`
 * ----------------------------------------------------------------
 * Sería el chequeo obvio —recalcular cada cotización guardada y contrastar
 * contra lo persistido— y da 116 diferencias **con el código sin tocar**: los
 * `computed_*` del seed (`supabase/seed/06_comercial.sql`) son aproximaciones
 * escritas a mano en SQL (`computed_cif = auction + 285 + 950`: sin factor DP,
 * sin seguro, sin gto/utilidad) y el `china_snapshot` del seed ni siquiera
 * tiene `purchase_china`. Nunca salieron del motor, así que ese número no
 * distingue una regresión de la aproximación del seed. Se reporta igual
 * (chequeo C), para que el silencio no se lea como acuerdo, pero el gate es
 * otro.
 *
 * LOS TRES CHEQUEOS
 * -----------------
 * A. Paridad de cálculo — el gate. Recalcula (1) las cotizaciones guardadas por
 *    el camino COMPLETO del editor (`build*EditPrefill` → defaults → motor) y
 *    (2) una rejilla sintética que cotiza DESDE LOS DEFAULTS, y compara todo
 *    contra un baseline congelado ANTES del cambio. Cero diferencias = ningún
 *    número se movió. Mismo patrón que `scripts/rbac-smoke.sh --check`.
 * B. Paridad de defaults + trampa 1 — auto-contenida, no necesita baseline.
 *    Campo por campo, `default*Inputs` alimentado desde los `params` de la
 *    versión publicada contra `default*Inputs` alimentado desde las columnas de
 *    `app_settings`. Y la aserción dirigida: mover el flete SOLO en los params
 *    de China mueve la póliza China y deja USA intacto.
 * C. Informativo — diferencias contra las columnas `computed_*` persistidas.
 *
 * La base no se modifica: todo lo que hace es `SELECT`.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

import {
  computeQuote,
  defaultInputs,
  type QuoteComputed,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import {
  computeChinaQuote,
  defaultChinaInputs,
  type ChinaComputed,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  computeOfficeQuote,
  defaultOfficeInputs,
  type OfficeComputed,
} from '@/features/cotizaciones/office/lib/build-quote-office'
import { initState, toQuoteInputs } from '@/features/cotizaciones/usa/utils'
import {
  buildChinaEditPrefill,
  buildOfficeEditPrefill,
  buildUsaEditPrefill,
} from '@/features/cotizaciones/lib/quote-edit-prefill'
import {
  CHINA_FORMULA_KEYS,
  USA_FORMULA_KEYS,
  type ChinaFormulaParams,
  type QuoteRates,
  type UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'
import type { QuoteSettingKey } from '@/features/configuracion/lib/quote-settings'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import type { VehicleType } from '@/features/cotizaciones/usa/types'

// ── Entrada/salida ──────────────────────────────────────────────────────────

const MODE = (process.argv[2] ?? '--check') as '--baseline' | '--check'
const BASELINE = `${process.cwd()}/scripts/.formula-baseline.json`
const CONTAINER = process.env.DB_CONTAINER ?? 'supabase_db_ip'

type Row = Record<string, unknown>

function sql(query: string): Row[] {
  const out = execFileSync(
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
      '-X',
      '-q',
      '-t',
      '-A',
      '-c',
      `select coalesce(json_agg(t), '[]') from (${query}) t`,
    ],
    { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 },
  )
  return JSON.parse(out.trim()) as Row[]
}

// ── Fuentes de parámetros ───────────────────────────────────────────────────

/**
 * Los params de un origen leídos de las COLUMNAS de `app_settings`. Es la
 * fuente vieja, y sobrevive acá a propósito: el chequeo B la contrasta contra
 * la versión publicada. Las columnas quedan inertes pero no se borraron
 * (docs/formulas-versionadas.md §5.5), así que se pueden seguir leyendo.
 */
function paramsFromRow<K extends QuoteSettingKey>(
  row: Row,
  keys: readonly K[],
): Record<K, number> {
  const out = {} as Record<K, number>
  for (const k of keys) {
    out[k] = Number(row[k])
  }
  return out
}

// ── Qué se congela de cada cálculo ──────────────────────────────────────────

interface Snapshot {
  id: string
  source: string
  values: Record<string, number>
}

function usaValues(c: QuoteComputed): Record<string, number> {
  return {
    computed_fees: c.computed_fees,
    computed_transfer_usa: c.computed_transfer_usa,
    computed_cif: c.computed_cif,
    computed_tax_ga: c.computed_tax_ga,
    computed_tax_iva: c.computed_tax_iva,
    computed_tax_ice: c.computed_tax_ice,
    computed_tax_total: c.computed_tax_total,
    computed_policy: c.computed_policy,
    computed_total_usd: c.computed_total_usd,
    computed_total_bob: c.computed_total_bob,
    computed_total_usd_blue: c.computed_total_usd_blue,
    participation_guarantee: c.computed_participation_guarantee,
    fob_base: c.breakdown.fob_base,
    freight: c.breakdown.freight,
    insurance: c.breakdown.insurance,
    fixed_costs: c.breakdown.fixed_costs,
    ...Object.fromEntries(
      Object.entries(c.constants_snapshot).map(([k, v]) => [
        `snap_${k}`,
        typeof v === 'boolean' ? (v ? 1 : 0) : v,
      ]),
    ),
  }
}

function chinaValues(c: ChinaComputed): Record<string, number> {
  return {
    transfer: c.transfer,
    poliza_usd: c.poliza_usd,
    parallel_total: c.parallel_total,
    total_usd: c.total_usd,
    total_bob: c.total_bob,
    total_usd_blue: c.total_usd_blue,
    poliza_cif: c.poliza.computed_cif,
    poliza_tax_ga: c.poliza.computed_tax_ga,
    poliza_tax_iva: c.poliza.computed_tax_iva,
    poliza_tax_ice: c.poliza.computed_tax_ice,
    poliza_policy: c.poliza.computed_policy,
    ...Object.fromEntries(
      Object.entries(c.snapshot.constants_used).map(([k, v]) => [
        `used_${k}`,
        v,
      ]),
    ),
  }
}

function officeValues(c: OfficeComputed): Record<string, number> {
  return {
    subtotal_usd: c.subtotal_usd,
    discount_usd: c.discount_usd,
    total_usd: c.total_usd,
    total_bob: c.total_bob,
    total_usd_blue: c.total_usd_blue,
  }
}

// ── Chequeo A (1) — cada cotización guardada, por el camino del editor ──────

function quoteSnapshot(
  quote: QuoteDetail,
  usa: UsaFormulaParams,
  china: ChinaFormulaParams,
  rates: QuoteRates,
): Snapshot {
  const source = String(quote.import_source)
  const mode = (quote.exchange_mode ?? 'both') as ExchangeMode

  if (source === 'china') {
    const p = buildChinaEditPrefill(quote, mode)
    const d = defaultChinaInputs(china, rates)
    const inputs: ChinaInputs = {
      ...d,
      ...(p.constants ?? {}),
      fob_or_msrp: p.purchase_china ?? 0,
      transport: p.transport ?? 0,
      blue_dollar: p.blue_dollar ?? d.blue_dollar,
      official_dollar: p.official_dollar ?? d.official_dollar,
    }
    return {
      id: quote.id,
      source,
      values: chinaValues(computeChinaQuote(inputs)),
    }
  }

  if (source === 'office') {
    const p = buildOfficeEditPrefill(quote, mode)
    const d = defaultOfficeInputs(rates)
    const c = computeOfficeQuote({
      agreed_price_usd: p.agreed_price_usd ?? d.agreed_price_usd,
      discount_usd: p.discount_usd ?? d.discount_usd,
      blue_dollar: p.blue_dollar ?? d.blue_dollar,
      official_dollar: p.official_dollar ?? d.official_dollar,
    })
    return { id: quote.id, source, values: officeValues(c) }
  }

  const prefill = buildUsaEditPrefill(quote, mode)
  const state = { ...initState(usa, rates), ...prefill.state }
  const inputs: QuoteInputs = toQuoteInputs(state)
  return { id: quote.id, source, values: usaValues(computeQuote(inputs)) }
}

// ── Chequeo A (2) — rejilla sintética, SIN snapshot que pise los defaults ───
//
// Las cotizaciones del seed tienen un `constants_snapshot` de 4 claves, y
// `snapNum` devuelve 0 para las que faltan (comportamiento actual, no se toca
// acá): recalcularlas deja casi todas las constantes en 0, así que por sí solas
// ejercitan poco los valores por defecto. Esta rejilla cotiza DESDE LOS
// DEFAULTS, sin prefill, para que las 21 + 19 constantes participen del gate.

const GRID = [0, 1234.56, 4840, 20000, 87654.32]
const VEHICLE_TYPES: VehicleType[] = ['auto', 'moto', 'hybrid', 'usa_chile']

function syntheticSnapshots(
  usa: UsaFormulaParams,
  china: ChinaFormulaParams,
  rates: QuoteRates,
): Snapshot[] {
  const out: Snapshot[] = []

  for (const vehicleType of VEHICLE_TYPES) {
    for (const amount of GRID) {
      for (const specialUsa of [false, true]) {
        const state = {
          ...initState(usa, rates),
          vehicleType,
          auction: amount,
          fob_or_msrp: amount === 0 ? 0 : amount * 1.1,
          crane: 285,
          transport: 950,
          special_usa_account_enabled: specialUsa,
        }
        out.push({
          id: `synthetic:usa:${vehicleType}:${amount}:${specialUsa}`,
          source: 'usa',
          values: usaValues(computeQuote(toQuoteInputs(state))),
        })
      }
    }
  }

  for (const amount of GRID) {
    const d = defaultChinaInputs(china, rates)
    out.push({
      id: `synthetic:china:${amount}`,
      source: 'china',
      values: chinaValues(
        computeChinaQuote({ ...d, fob_or_msrp: amount, transport: 1180 }),
      ),
    })
  }

  for (const amount of GRID) {
    for (const discount of [0, 800, amount * 2]) {
      const d = defaultOfficeInputs(rates)
      out.push({
        id: `synthetic:office:${amount}:${discount}`,
        source: 'office',
        values: officeValues(
          computeOfficeQuote({
            ...d,
            agreed_price_usd: amount,
            discount_usd: discount,
          }),
        ),
      })
    }
  }

  return out
}

// ── Comparadores ────────────────────────────────────────────────────────────

interface Diff {
  id: string
  field: string
  a: number
  b: number
}

function diffValues(
  id: string,
  a: Record<string, number>,
  b: Record<string, number>,
): Diff[] {
  const out: Diff[] = []
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const va = a[key]
    const vb = b[key]
    if (va === undefined || vb === undefined || va !== vb) {
      out.push({ id, field: key, a: va ?? NaN, b: vb ?? NaN })
    }
  }
  return out
}

function printDiffs(label: string, diffs: Diff[], limit = 15) {
  if (diffs.length === 0) {
    return
  }
  console.log(`    ${label} — ${diffs.length} diferencia(s):`)
  for (const d of diffs.slice(0, limit)) {
    console.log(
      `      ${d.id.slice(0, 34).padEnd(34)} ${d.field.padEnd(34)} ${d.a} ≠ ${d.b}`,
    )
  }
  if (diffs.length > limit) {
    console.log(`      … y ${diffs.length - limit} más`)
  }
}

// ── Main ────────────────────────────────────────────────────────────────────

const settings = sql('select * from public.app_settings where id = 1')[0]
if (!settings) {
  console.error('ERROR: app_settings id=1 no existe en la base local.')
  process.exit(2)
}

const rates: QuoteRates = {
  blue_dollar: Number(settings.quote_blue_dollar),
  official_dollar: Number(settings.quote_official_dollar),
}

const published = new Map(
  sql(
    `select import_source, version, params
       from public.quote_formula_versions
      where status = 'published'`,
  ).map((v) => [String(v.import_source), v]),
)

const quotes = sql(
  'select * from public.quotes order by import_source, created_at, id',
) as unknown as QuoteDetail[]

// Con `--baseline` los params salen de las columnas de `app_settings` (la
// fuente vieja); con `--check`, de la versión publicada (la nueva). Las v1 se
// sembraron leyendo `app_settings`, así que las dos fuentes tienen que dar
// exactamente lo mismo.
const usaVersion = published.get('usa')
const chinaVersion = published.get('china')
if (MODE === '--check' && (!usaVersion || !chinaVersion)) {
  console.error(
    'ERROR: faltan versiones publicadas en quote_formula_versions (usa/china).',
  )
  process.exit(2)
}

const usaParams: UsaFormulaParams = paramsFromRow(
  MODE === '--baseline' ? settings : (usaVersion!.params as Row),
  USA_FORMULA_KEYS,
)
const chinaParams: ChinaFormulaParams = paramsFromRow(
  MODE === '--baseline' ? settings : (chinaVersion!.params as Row),
  CHINA_FORMULA_KEYS,
)

const snapshots: Snapshot[] = [
  ...quotes.map((q) => quoteSnapshot(q, usaParams, chinaParams, rates)),
  ...syntheticSnapshots(usaParams, chinaParams, rates),
]

const counts = snapshots.reduce<Record<string, number>>((acc, s) => {
  acc[s.source] = (acc[s.source] ?? 0) + 1
  return acc
}, {})
const countLine = Object.entries(counts)
  .map(([k, v]) => `${k} ${v}`)
  .join(' · ')
const valueCount = snapshots.reduce(
  (n, s) => n + Object.keys(s.values).length,
  0,
)

if (MODE === '--baseline') {
  writeFileSync(BASELINE, `${JSON.stringify(snapshots, null, 2)}\n`)
  console.log(
    `→ baseline congelado: ${snapshots.length} cálculos (${countLine}) · ${valueCount} valores`,
  )
  console.log(`  ${BASELINE}`)
  process.exit(0)
}

let failed = false

// ── A · paridad de cálculo contra el baseline ───────────────────────────────
console.log(
  `A · paridad de cálculo (camino nuevo vs baseline) — ${valueCount} valores`,
)
if (!existsSync(BASELINE)) {
  console.log(
    `  ✗ no existe ${BASELINE} — corré primero ./scripts/verify-formula-parity.sh --baseline`,
  )
  failed = true
} else {
  const base = JSON.parse(readFileSync(BASELINE, 'utf8')) as Snapshot[]
  const baseById = new Map(base.map((s) => [s.id, s]))
  const perSource: Record<string, { n: number; diffs: Diff[] }> = {}
  for (const snap of snapshots) {
    const bucket = (perSource[snap.source] ??= { n: 0, diffs: [] })
    bucket.n += 1
    const prev = baseById.get(snap.id)
    if (!prev) {
      bucket.diffs.push({
        id: snap.id,
        field: '(falta en el baseline)',
        a: 0,
        b: 0,
      })
      continue
    }
    bucket.diffs.push(...diffValues(snap.id, prev.values, snap.values))
  }
  const missing = base.filter((b) => !snapshots.some((s) => s.id === b.id))
  for (const [source, { n, diffs }] of Object.entries(perSource)) {
    console.log(
      `  ${diffs.length === 0 ? '✓' : '✗'} ${source.padEnd(6)} ${String(n).padStart(3)} cálculos · ${diffs.length} diferencia(s)`,
    )
    printDiffs(source, diffs)
    if (diffs.length > 0) {
      failed = true
    }
  }
  if (missing.length > 0) {
    console.log(`  ✗ ${missing.length} cálculo(s) del baseline ya no están`)
    failed = true
  }
}

// ── B · paridad de defaults + trampa 1 ──────────────────────────────────────
console.log('\nB · paridad de defaults versión ↔ app_settings, y trampa 1')

const usaFromSettings = defaultInputs(
  paramsFromRow(settings, USA_FORMULA_KEYS),
  rates,
)
const usaFromVersion = defaultInputs(usaParams, rates)
const usaDefaultDiffs = diffValues(
  'usa',
  usaFromSettings as unknown as Record<string, number>,
  usaFromVersion as unknown as Record<string, number>,
)
console.log(
  `  ${usaDefaultDiffs.length === 0 ? '✓' : '✗'} usa    ${USA_FORMULA_KEYS.length} params · ${usaDefaultDiffs.length} diferencia(s)`,
)
printDiffs('usa defaults', usaDefaultDiffs)
if (usaDefaultDiffs.length > 0) {
  failed = true
}

const chinaFromSettings = defaultChinaInputs(
  paramsFromRow(settings, CHINA_FORMULA_KEYS),
  rates,
)
const chinaFromVersion = defaultChinaInputs(chinaParams, rates)
const chinaDefaultDiffs = diffValues(
  'china',
  chinaFromSettings as unknown as Record<string, number>,
  chinaFromVersion as unknown as Record<string, number>,
)
console.log(
  `  ${chinaDefaultDiffs.length === 0 ? '✓' : '✗'} china  ${CHINA_FORMULA_KEYS.length} params · ${chinaDefaultDiffs.length} diferencia(s)`,
)
printDiffs('china defaults', chinaDefaultDiffs)
if (chinaDefaultDiffs.length > 0) {
  failed = true
}

const officeDefaults = defaultOfficeInputs(rates)
const officeOk =
  officeDefaults.blue_dollar === rates.blue_dollar &&
  officeDefaults.official_dollar === rates.official_dollar
console.log(
  `  ${officeOk ? '✓' : '✗'} office   0 params versionables · los 2 TC salen de app_settings`,
)
if (!officeOk) {
  failed = true
}

// Trampa 1: la póliza de China la calcula el motor de USA, pero con los
// coeficientes de CHINA. Con las v1 los 12 compartidos son idénticos en los dos
// orígenes, así que ningún test los distinguiría; acá se los separa a propósito.
const PROBE_FLETE = 12345
const chinaProbe = computeChinaQuote({
  ...defaultChinaInputs({ ...chinaParams, quote_flete: PROBE_FLETE }, rates),
  fob_or_msrp: 20000,
})
const chinaBase = computeChinaQuote({ ...chinaFromVersion, fob_or_msrp: 20000 })
const usaBase = computeQuote({ ...usaFromVersion, auction: 20000 })
const polizaMoved =
  chinaProbe.poliza.computed_cif ===
  chinaBase.poliza.computed_cif - chinaFromVersion.flete + PROBE_FLETE
const usaIntact = usaBase.breakdown.freight === usaParams.quote_flete
console.log(
  `  ${polizaMoved && usaIntact ? '✓' : '✗'} trampa 1: flete China ${chinaFromVersion.flete} → ${PROBE_FLETE} mueve la póliza China` +
    ` (CIF ${chinaBase.poliza.computed_cif} → ${chinaProbe.poliza.computed_cif}) y USA sigue con flete ${usaBase.breakdown.freight}`,
)
if (!polizaMoved || !usaIntact) {
  failed = true
}

// ── C · informativo: contra las columnas computed_* persistidas ─────────────
console.log('\nC · informativo — contra las columnas computed_* persistidas')
const PERSISTED: Record<string, Record<string, string>> = {
  usa: {
    computed_cif: 'computed_cif',
    computed_tax_total: 'computed_tax_total',
    computed_total_usd: 'computed_total_usd',
    computed_total_bob: 'computed_total_bob',
  },
  china: { total_usd: 'computed_total_usd', total_bob: 'computed_total_bob' },
  office: { total_usd: 'computed_total_usd', total_bob: 'computed_total_bob' },
}
const quoteById = new Map(
  quotes.map((q) => [q.id, q as unknown as Row] as const),
)
let persistedDiffs = 0
for (const snap of snapshots) {
  const q = quoteById.get(snap.id)
  if (!q) {
    continue
  }
  for (const [field, column] of Object.entries(PERSISTED[snap.source] ?? {})) {
    const stored = q[column]
    if (stored == null) {
      continue
    }
    if (Math.abs((snap.values[field] ?? 0) - Number(stored)) > 0.011) {
      persistedDiffs += 1
    }
  }
}
console.log(
  `  · ${persistedDiffs} diferencia(s) — PREEXISTENTES, no es un gate: el seed escribe`,
)
console.log(
  '    los computed_* a mano en SQL (supabase/seed/06_comercial.sql), no salen del motor.',
)

console.log(
  `\n${failed ? '✗ FALLÓ' : '✓ OK'} — ${snapshots.length} cálculos (${countLine}) · ${valueCount} valores comparados`,
)
process.exit(failed ? 1 : 0)
