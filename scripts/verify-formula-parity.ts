/* eslint-disable no-console */
/**
 * verify-formula-parity — B · paridad de defaults + trampa 1
 *
 * **FECHA DE MUERTE: cuando se borren las columnas inertes de `app_settings`**.
 * Ese trabajo está fuera de alcance; el
 * día que se haga, este script pierde su referencia y se borra entero junto
 * con las columnas que ya no lee. Ahora, en 2026-08-27, vive como aserción de
 * que las versiones publicadas no se desviaron de los valores sembrados desde
 * `app_settings` y que la separación USA/China es real y no nominal.
 *
 * Lo que verifica (auto-contenido, no necesita baseline):
 *
 * - Campo por campo, `default*Inputs` alimentado desde los `params` de la
 *   versión publicada coincide exactamente con `default*Inputs` alimentado
 *   desde las columnas de `app_settings`, en los tres orígenes.
 * - Trampa 1 (la póliza de China calcula con los params de CHINA, no USA):
 *   mover el flete **sólo** en los params de China mueve la póliza China y
 *   deja USA intacto.
 *
 * Se corre contra la base local vía `docker exec ... psql` y carga los motores
 * reales con `node_modules/.bin/jiti` + `JITI_ALIAS`.
 *
 * La base no se modifica: todo lo que hace es `SELECT`.
 */

import { execFileSync } from 'node:child_process'

import {
  computeQuote,
  defaultInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import {
  computeChinaQuote,
  defaultChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  computeDealerQuote,
  defaultDealerInputs,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import {
  CHINA_FORMULA_KEYS,
  DEALER_FORMULA_KEYS,
  USA_FORMULA_KEYS,
  readFormulaParams,
  type QuoteRates,
} from '@/features/configuracion/lib/quote-formula'
import type { QuoteSettingKey } from '@/features/configuracion/lib/quote-settings'
import { stackLocal } from './lib/stack-local.mjs'

const CONTAINER = process.env.DB_CONTAINER ?? stackLocal().contenedorDb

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

interface Diff {
  field: string
  a: number
  b: number
}

function diffValues(
  a: Record<string, number>,
  b: Record<string, number>,
): Diff[] {
  const out: Diff[] = []
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const va = a[key]
    const vb = b[key]
    if (va === undefined || vb === undefined || va !== vb) {
      out.push({ field: key, a: va ?? NaN, b: vb ?? NaN })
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
    console.log(`      ${d.field.padEnd(34)} ${d.a} ≠ ${d.b}`)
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

const usaVersion = published.get('usa')
const chinaVersion = published.get('china')
if (!usaVersion || !chinaVersion) {
  console.error(
    'ERROR: faltan versiones publicadas en quote_formula_versions (usa/china).',
  )
  process.exit(2)
}

const usaFromSettings = defaultInputs(
  paramsFromRow(settings, USA_FORMULA_KEYS),
  rates,
)
const usaFromVersion = defaultInputs(
  paramsFromRow(usaVersion.params as Row, USA_FORMULA_KEYS),
  rates,
)
const usaDefaultDiffs = diffValues(
  usaFromSettings as unknown as Record<string, number>,
  usaFromVersion as unknown as Record<string, number>,
)

const chinaFromSettings = defaultChinaInputs(
  paramsFromRow(settings, CHINA_FORMULA_KEYS),
  rates,
)
const chinaFromVersion = defaultChinaInputs(
  paramsFromRow(chinaVersion.params as Row, CHINA_FORMULA_KEYS),
  rates,
)
const chinaDefaultDiffs = diffValues(
  chinaFromSettings as unknown as Record<string, number>,
  chinaFromVersion as unknown as Record<string, number>,
)

console.log('B · paridad de defaults versión ↔ app_settings, y trampa 1\n')

console.log(
  `  ${usaDefaultDiffs.length === 0 ? '✓' : '✗'} usa    ${USA_FORMULA_KEYS.length} params · ${usaDefaultDiffs.length} diferencia(s)`,
)
printDiffs('usa defaults', usaDefaultDiffs)

console.log(
  `  ${chinaDefaultDiffs.length === 0 ? '✓' : '✗'} china  ${CHINA_FORMULA_KEYS.length} params · ${chinaDefaultDiffs.length} diferencia(s)`,
)
printDiffs('china defaults', chinaDefaultDiffs)

// Trampa 1: la póliza de China calcula con los parámetros de CHINA.
const PROBE_FLETE = 12345
const chinaProbe = computeChinaQuote({
  ...defaultChinaInputs(
    paramsFromRow(
      {
        ...(chinaVersion.params as Record<string, unknown>),
        quote_flete: PROBE_FLETE,
      },
      CHINA_FORMULA_KEYS,
    ),
    rates,
  ),
  fob_or_msrp: 20000,
})
const chinaBase = computeChinaQuote({ ...chinaFromVersion, fob_or_msrp: 20000 })
const usaBase = computeQuote({ ...usaFromVersion, auction: 20000 })
const polizaMoved =
  chinaProbe.poliza.computed_cif ===
  chinaBase.poliza.computed_cif - Number(chinaFromVersion.flete) + PROBE_FLETE
const usaIntact =
  usaBase.breakdown.freight ===
  Number(paramsFromRow(settings, USA_FORMULA_KEYS).quote_flete)
console.log(
  `  ${polizaMoved && usaIntact ? '✓' : '✗'} trampa 1: flete China ${Number(chinaFromVersion.flete)} → ${PROBE_FLETE} mueve la póliza China` +
    ` (CIF ${chinaBase.poliza.computed_cif} → ${chinaProbe.poliza.computed_cif}) y USA sigue con flete ${usaBase.breakdown.freight}`,
)

// ── C · Compra dealer USA (20261030120000) ──────────────────────────────────
// No tiene columnas en app_settings (sus ocho claves nacieron versionadas), así
// que no hay paridad versión ↔ app_settings que medir: se mide que la v1
// publicada esté completa, que dé los defaults de la hoja COTIZACIÓN por
// contenedor, y que su póliza calcule con SUS params y no con los de USA.
console.log('\nC · Compra dealer USA\n')

const dealerVersion = published.get('dealer')
const dealerParams = dealerVersion
  ? readFormulaParams('dealer', dealerVersion.params as Row)
  : null
console.log(
  `  ${dealerParams ? '✓' : '✗'} v${dealerVersion?.version ?? '?'} publicada y completa (${DEALER_FORMULA_KEYS.length} params)`,
)

let dealerOk = dealerParams != null
if (dealerParams) {
  const expected = {
    20: { transport: 9000, hybrid_export_cost: 1200 },
    40: { transport: 5300, hybrid_export_cost: 600 },
  } as const
  for (const container of [20, 40] as const) {
    const d = defaultDealerInputs(dealerParams, rates, container)
    const okContainer =
      d.transport === expected[container].transport &&
      d.hybrid_export_cost === expected[container].hybrid_export_cost &&
      d.fees_percent === 0.1 &&
      d.transfer_percent === 0.04 &&
      d.crane === 1200 &&
      d.commission === 1000 &&
      d.documentation === 700
    dealerOk &&= okContainer
    console.log(
      `  ${okContainer ? '✓' : '✗'} ${container} pies: transporte ${d.transport} · export ${d.hybrid_export_cost} · fee ${d.fees_percent} · transferencia ${d.transfer_percent} · grúa ${d.crane} · comisión ${d.commission} · documentación ${d.documentation}`,
    )
  }

  // Los dorados del Excel, con los TC del test (no los del día).
  const golden = (container: 20 | 40, price: number, policy: number) =>
    computeDealerQuote({
      ...defaultDealerInputs(
        dealerParams,
        { official_dollar: 11.84, blue_dollar: 12.3 },
        container,
      ),
      dealer_price: price,
      policy_manual_usd: policy,
    }).total_usd_blue
  const g20 = golden(20, 65000, 23000)
  const g40 = golden(40, 36000, 14000)
  const goldenOk = g20 === 109600 && g40 === 63460
  dealerOk &&= goldenOk
  console.log(
    `  ${goldenOk ? '✓' : '✗'} dorados del Excel (TCO 11,84 · TCP 12,30): 20 pies → ${g20} (109600) · 40 pies → ${g40} (63460)`,
  )

  // Trampa cruzada: mover el flete en la serie de dealer mueve su póliza y no
  // la de USA, y al revés.
  const dealerProbe = computeDealerQuote({
    ...defaultDealerInputs(
      { ...dealerParams, quote_flete: PROBE_FLETE },
      rates,
      20,
    ),
    dealer_price: 20000,
  })
  const dealerBase = computeDealerQuote({
    ...defaultDealerInputs(dealerParams, rates, 20),
    dealer_price: 20000,
  })
  const dealerMoved =
    dealerProbe.poliza.computed_cif ===
    dealerBase.poliza.computed_cif - dealerParams.quote_flete + PROBE_FLETE
  const usaUntouched =
    computeQuote({ ...usaFromVersion, auction: 20000 }).breakdown.freight ===
    Number((usaVersion.params as Row).quote_flete)
  const crossOk = dealerMoved && usaUntouched
  dealerOk &&= crossOk
  console.log(
    `  ${crossOk ? '✓' : '✗'} trampa cruzada: flete dealer ${dealerParams.quote_flete} → ${PROBE_FLETE} mueve la póliza dealer` +
      ` (CIF ${dealerBase.poliza.computed_cif} → ${dealerProbe.poliza.computed_cif}) y USA sigue con su flete`,
  )
}

const failed =
  usaDefaultDiffs.length > 0 ||
  chinaDefaultDiffs.length > 0 ||
  !polizaMoved ||
  !usaIntact ||
  !dealerOk
console.log(`\n${failed ? '✗ FALLÓ' : '✓ OK'}`)
process.exit(failed ? 1 : 0)
