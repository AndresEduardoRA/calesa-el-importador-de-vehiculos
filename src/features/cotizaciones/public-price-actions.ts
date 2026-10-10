'use server'

import { createClient } from '@/lib/supabase/server'
import {
  computeQuote,
  defaultInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import {
  computeChinaQuote,
  defaultChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import { computePublicPriceRange } from '@/features/cotizaciones/lib/public-price-range'
import {
  getPublishedFormulaVersion,
  type FormulaVersionOf,
} from '@/features/cotizaciones/queries/formula-versions'
import { getExchangeRates } from '@/features/configuracion/queries/exchange-rates'
import type { QuoteRates } from '@/features/configuracion/lib/quote-formula'
import type { ImportSource } from '@/types/database'

/**
 * El recálculo del precio público (docs/precio-publico.md §5): corre el motor
 * REAL de TypeScript (`computeQuote`/`computeChinaQuote`, los mismos que
 * `pnpm verify:formulas` vigila) y escribe el par ya redondeado en las
 * columnas materializadas. Ninguna fórmula se reimplementa acá — esto sólo
 * decide QUÉ base entra al motor y qué se hace con el resultado.
 *
 * Se llama desde los momentos exactos del §5.2, y de ninguno más:
 * publicar una versión de fórmula (`recalculatePublicPricesAfterFormulaPublish`),
 * mover un tipo de cambio (`recalculatePublicPricesAfterRateChange`), cambiar
 * la holgura de un origen o prender `show_price_ranges`
 * (`recalculatePublicPricesForOrigins`) y guardar/publicar un vehículo
 * (`recalculate{Usa,China,Office}VehiclePublicPrice`, una fila).
 *
 * NINGUNA de estas funciones lanza: un fallo de cálculo o de escritura deja la
 * fila en «sin precio» (nunca en un precio viejo) y lo deja dicho con
 * `console.error` — visible y ruidoso a propósito (§5.3: "un precio equivocado
 * es peor que ningún precio"), pero sin tumbar la acción principal (guardar el
 * vehículo, publicar la fórmula, mover el dólar) que disparó el recálculo.
 *
 * Los tres «recalcular todo» además DEVUELVEN el fallo (`string | null`, `null`
 * = todo escrito) para el caller que tiene pantalla donde mostrarlo: guardar
 * `/configuracion/sitio-web`. Los que no tienen dónde mostrarlo lo ignoran,
 * como antes.
 */

type ServerClient = Awaited<ReturnType<typeof createClient>>

interface PublicPriceColumns {
  public_price_from_usd: number | null
  public_price_to_usd: number | null
  public_price_version_id: string | null
  public_price_blue: number | null
  public_price_official: number | null
  public_price_at: string | null
}

/** «Sin precio»: las seis columnas en `NULL`, nunca 0, nunca una sola. */
const NO_PUBLIC_PRICE: PublicPriceColumns = {
  public_price_from_usd: null,
  public_price_to_usd: null,
  public_price_version_id: null,
  public_price_blue: null,
  public_price_official: null,
  public_price_at: null,
}

function pricedColumns(
  range: { from: number; to: number },
  versionId: string | null,
  rates: QuoteRates,
): PublicPriceColumns {
  return {
    public_price_from_usd: range.from,
    public_price_to_usd: range.to,
    public_price_version_id: versionId,
    public_price_blue: rates.blue_dollar,
    public_price_official: rates.official_dollar,
    public_price_at: new Date().toISOString(),
  }
}

type PublicPriceOrigin = 'usa' | 'china' | 'office'

/**
 * Resultado de un «recalcular todo»: `null` si cada fila se escribió, o el
 * texto para mostrar. `missingInputs` es que no se pudieron leer los TC o la
 * holgura: ahí todas las filas quedaron en «sin precio» (el lado seguro), pero
 * el origen no quedó sellado y quien guardó tiene que enterarse.
 */
function recalcFailure(
  label: string,
  total: number,
  failed: number,
  missingInputs: boolean,
): string | null {
  const problems: string[] = []
  if (missingInputs) {
    problems.push(
      'no se pudieron leer los tipos de cambio o la holgura, así que quedó sin precio',
    )
  }
  if (failed > 0) {
    problems.push(`${failed} de ${total} filas no se pudieron escribir`)
  }
  return problems.length > 0 ? `${label}: ${problems.join(' y ')}` : null
}

/**
 * Las seis columnas del precio público en los argumentos de
 * `apply_vehicle_public_price`. «Sin precio» no manda ninguno (la RPC los
 * tiene con `DEFAULT NULL`): el cliente tipado no deja pasar un `null`.
 */
function applyPriceArgs(cols: PublicPriceColumns) {
  return {
    ...(cols.public_price_from_usd != null
      ? { p_from: cols.public_price_from_usd }
      : {}),
    ...(cols.public_price_to_usd != null
      ? { p_to: cols.public_price_to_usd }
      : {}),
    ...(cols.public_price_version_id != null
      ? { p_version_id: cols.public_price_version_id }
      : {}),
    ...(cols.public_price_blue != null
      ? { p_blue: cols.public_price_blue }
      : {}),
    ...(cols.public_price_official != null
      ? { p_official: cols.public_price_official }
      : {}),
  }
}

/**
 * Cuando el `UPDATE` directo con el cliente del usuario no encuentra la fila
 * (la RLS devuelve **cero filas, no un error**: un asesor que no creó el
 * vehículo USA, o cualquiera que no sea admin/owner en China/Oficina), el
 * precio se materializa por `apply_vehicle_public_price`, que exige la clave
 * `vehicles.showcase.write`. Sin esta salida el recálculo de quien publica con
 * la clave pero sin ser dueño de la ficha dejaba el precio público viejo, sin
 * ningún error. Quien ya podía escribir por RLS (admin/owner, o el asesor que
 * creó el vehículo USA) sigue por el camino directo, sin cambios — y sin
 * depender de que conserve la clave.
 *
 * Nunca lanza, igual que las funciones que la llaman.
 */
async function writePublicPrice(
  supabase: ServerClient,
  origin: PublicPriceOrigin,
  id: string,
  cols: PublicPriceColumns,
  tag: string,
): Promise<void> {
  const direct =
    origin === 'usa'
      ? await supabase.from('vehicles').update(cols).eq('id', id).select('id')
      : origin === 'china'
        ? await supabase
            .from('catalog_vehicles')
            .update(cols)
            .eq('id', id)
            .select('id')
        : await supabase
            .from('office_vehicles')
            .update(cols)
            .eq('id', id)
            .select('id')
  if (direct.error) {
    console.error(`${tag}:`, direct.error.message)
    return
  }
  if ((direct.data ?? []).length > 0) {
    return
  }
  const { error } = await supabase.rpc('apply_vehicle_public_price', {
    p_origin: origin,
    p_id: id,
    ...applyPriceArgs(cols),
  })
  if (error) {
    console.error(`${tag}:`, error.message)
  }
}

/** Los dos TC vigentes, en la forma que piden los motores. `null` si la fila
 * singleton de `app_settings` no se pudo leer — ahí no hay con qué calcular
 * nada, y el caller cae a «sin precio». */
async function currentRates(): Promise<QuoteRates | null> {
  const rates = await getExchangeRates()
  if (!rates) {
    return null
  }
  return { blue_dollar: rates.blue, official_dollar: rates.official }
}

interface PriceRangeSlack {
  usa: number
  china: number
  office: number
}

async function priceRangeSlack(
  supabase: ServerClient,
): Promise<PriceRangeSlack | null> {
  const { data } = await supabase
    .from('web_settings')
    .select(
      'price_range_slack_usa, price_range_slack_china, price_range_slack_office',
    )
    .eq('id', 1)
    .maybeSingle<{
      price_range_slack_usa: number
      price_range_slack_china: number
      price_range_slack_office: number
    }>()
  if (!data) {
    return null
  }
  return {
    usa: data.price_range_slack_usa,
    china: data.price_range_slack_china,
    office: data.price_range_slack_office,
  }
}

// ── USA ──────────────────────────────────────────────────────────────────

interface UsaBaseRow {
  buy_now_price: number | null
  public_price_usd: number | null
}

/**
 * `public_price_usd` es override de la BASE (doc §3): si tiene valor, la
 * fórmula no corre para esta fila y la versión queda `null` a propósito — es
 * el mismo criterio que Oficina, "la ausencia significa algo".
 *
 * Sin `buy_now_price` no hay base: un lote en subasta abierta no tiene precio
 * de compra comprometible, y no se estima el martillo (doc §3).
 */
function usaBase(
  row: UsaBaseRow,
  version: FormulaVersionOf<'usa'> | null,
  rates: QuoteRates,
): { base: number; versionId: string | null } | null {
  if (row.public_price_usd != null) {
    return row.public_price_usd > 0
      ? { base: row.public_price_usd, versionId: null }
      : null
  }
  if (row.buy_now_price == null || row.buy_now_price <= 0 || !version) {
    return null
  }
  const computed = computeQuote({
    ...defaultInputs(version.params, rates),
    auction: row.buy_now_price,
  })
  return { base: computed.computed_total_usd_blue, versionId: version.id }
}

function usaWrite(
  row: UsaBaseRow,
  version: FormulaVersionOf<'usa'> | null,
  rates: QuoteRates | null,
  slack: number | null,
): PublicPriceColumns {
  if (!rates || slack == null) {
    return NO_PUBLIC_PRICE
  }
  const resolved = usaBase(row, version, rates)
  if (!resolved) {
    return NO_PUBLIC_PRICE
  }
  const range = computePublicPriceRange(resolved.base, slack)
  if (!range) {
    return NO_PUBLIC_PRICE
  }
  return pricedColumns(range, resolved.versionId, rates)
}

export async function recalculateUsaVehiclePublicPrice(
  id: string,
): Promise<void> {
  const supabase = await createClient()
  const [{ data: row, error: rowError }, version, rates, slack] =
    await Promise.all([
      supabase
        .from('vehicles')
        .select('buy_now_price, public_price_usd')
        .eq('id', id)
        .maybeSingle<UsaBaseRow>(),
      getPublishedFormulaVersion('usa'),
      currentRates(),
      priceRangeSlack(supabase),
    ])
  if (rowError) {
    console.error('recalculateUsaVehiclePublicPrice:', rowError.message)
    return
  }
  if (!row) {
    return
  }
  await writePublicPrice(
    supabase,
    'usa',
    id,
    usaWrite(row, version, rates, slack?.usa ?? null),
    'recalculateUsaVehiclePublicPrice',
  )
}

export async function recalculateAllUsaPublicPrices(): Promise<string | null> {
  const supabase = await createClient()
  const [{ data: rows, error: rowsError }, version, rates, slack] =
    await Promise.all([
      supabase
        .from('vehicles')
        .select('id, buy_now_price, public_price_usd')
        .is('deleted_at', null)
        .returns<(UsaBaseRow & { id: string })[]>(),
      getPublishedFormulaVersion('usa'),
      currentRates(),
      priceRangeSlack(supabase),
    ])
  if (rowsError) {
    console.error('recalculateAllUsaPublicPrices:', rowsError.message)
    return `USA: no se pudieron leer las filas (${rowsError.message})`
  }
  let failed = 0
  for (const row of rows ?? []) {
    const { error } = await supabase
      .from('vehicles')
      .update(usaWrite(row, version, rates, slack?.usa ?? null))
      .eq('id', row.id)
    if (error) {
      failed += 1
      console.error('recalculateAllUsaPublicPrices:', row.id, error.message)
    }
  }
  return recalcFailure(
    'USA',
    (rows ?? []).length,
    failed,
    rates == null || slack == null,
  )
}

// ── China ────────────────────────────────────────────────────────────────

interface ChinaBaseRow {
  purchase_price_china: number | null
  public_price_usd: number | null
}

function chinaBase(
  row: ChinaBaseRow,
  version: FormulaVersionOf<'china'> | null,
  rates: QuoteRates,
): { base: number; versionId: string | null } | null {
  if (row.public_price_usd != null) {
    return row.public_price_usd > 0
      ? { base: row.public_price_usd, versionId: null }
      : null
  }
  if (
    row.purchase_price_china == null ||
    row.purchase_price_china <= 0 ||
    !version
  ) {
    return null
  }
  const computed = computeChinaQuote({
    ...defaultChinaInputs(version.params, rates),
    fob_or_msrp: row.purchase_price_china,
  })
  return { base: computed.total_usd, versionId: version.id }
}

function chinaWrite(
  row: ChinaBaseRow,
  version: FormulaVersionOf<'china'> | null,
  rates: QuoteRates | null,
  slack: number | null,
): PublicPriceColumns {
  if (!rates || slack == null) {
    return NO_PUBLIC_PRICE
  }
  const resolved = chinaBase(row, version, rates)
  if (!resolved) {
    return NO_PUBLIC_PRICE
  }
  const range = computePublicPriceRange(resolved.base, slack)
  if (!range) {
    return NO_PUBLIC_PRICE
  }
  return pricedColumns(range, resolved.versionId, rates)
}

export async function recalculateChinaVehiclePublicPrice(
  id: string,
): Promise<void> {
  const supabase = await createClient()
  const [{ data: row, error: rowError }, version, rates, slack] =
    await Promise.all([
      supabase
        .from('catalog_vehicles')
        .select('purchase_price_china, public_price_usd')
        .eq('id', id)
        .maybeSingle<ChinaBaseRow>(),
      getPublishedFormulaVersion('china'),
      currentRates(),
      priceRangeSlack(supabase),
    ])
  if (rowError) {
    console.error('recalculateChinaVehiclePublicPrice:', rowError.message)
    return
  }
  if (!row) {
    return
  }
  await writePublicPrice(
    supabase,
    'china',
    id,
    chinaWrite(row, version, rates, slack?.china ?? null),
    'recalculateChinaVehiclePublicPrice',
  )
}

export async function recalculateAllChinaPublicPrices(): Promise<
  string | null
> {
  const supabase = await createClient()
  const [{ data: rows, error: rowsError }, version, rates, slack] =
    await Promise.all([
      // Fuera de la papelera, mismo criterio que USA. La RLS ya esconde esas
      // filas; el filtro explícito es para no depender de ella (y restaurar
      // un lote recalcula a los suyos: su sello quedó viejo mientras tanto —
      // docs/papelera-vehiculos.md §1.4, punto 2).
      supabase
        .from('catalog_vehicles')
        .select('id, purchase_price_china, public_price_usd')
        .is('deleted_at', null)
        .returns<(ChinaBaseRow & { id: string })[]>(),
      getPublishedFormulaVersion('china'),
      currentRates(),
      priceRangeSlack(supabase),
    ])
  if (rowsError) {
    console.error('recalculateAllChinaPublicPrices:', rowsError.message)
    return `China: no se pudieron leer las filas (${rowsError.message})`
  }
  let failed = 0
  for (const row of rows ?? []) {
    const { error } = await supabase
      .from('catalog_vehicles')
      .update(chinaWrite(row, version, rates, slack?.china ?? null))
      .eq('id', row.id)
    if (error) {
      failed += 1
      console.error('recalculateAllChinaPublicPrices:', row.id, error.message)
    }
  }
  return recalcFailure(
    'China',
    (rows ?? []).length,
    failed,
    rates == null || slack == null,
  )
}

// ── Oficina ──────────────────────────────────────────────────────────────

/**
 * Oficina no corre ninguna fórmula (`OFFICE_FORMULA_KEYS` vacío): la base es
 * `price_usd` tal cual, y `public_price_version_id` queda `NULL` a propósito
 * (doc §3, §5.1) — nunca cae "sin precio" por falta de versión publicada.
 */
function officeWrite(
  row: { price_usd: number | null },
  rates: QuoteRates | null,
  slack: number | null,
): PublicPriceColumns {
  if (!rates || slack == null) {
    return NO_PUBLIC_PRICE
  }
  if (row.price_usd == null || row.price_usd <= 0) {
    return NO_PUBLIC_PRICE
  }
  const range = computePublicPriceRange(row.price_usd, slack)
  if (!range) {
    return NO_PUBLIC_PRICE
  }
  return pricedColumns(range, null, rates)
}

export async function recalculateOfficeVehiclePublicPrice(
  id: string,
): Promise<void> {
  const supabase = await createClient()
  const [{ data: row, error: rowError }, rates, slack] = await Promise.all([
    supabase
      .from('office_vehicles')
      .select('price_usd')
      .eq('id', id)
      .maybeSingle<{ price_usd: number | null }>(),
    currentRates(),
    priceRangeSlack(supabase),
  ])
  if (rowError) {
    console.error('recalculateOfficeVehiclePublicPrice:', rowError.message)
    return
  }
  if (!row) {
    return
  }
  await writePublicPrice(
    supabase,
    'office',
    id,
    officeWrite(row, rates, slack?.office ?? null),
    'recalculateOfficeVehiclePublicPrice',
  )
}

/**
 * Oficina: recalcula todas sus filas. Lo llaman, por
 * `recalculatePublicPricesForOrigins`, el cambio de holgura, el encendido de
 * `show_price_ranges` y el movimiento de un tipo de cambio (el sello compara
 * los TC). Ninguna fórmula la mueve: su base es `price_usd`, que se recalcula
 * al guardar la ficha.
 */
export async function recalculateAllOfficePublicPrices(): Promise<
  string | null
> {
  const supabase = await createClient()
  const [{ data: rows, error: rowsError }, rates, slack] = await Promise.all([
    supabase
      .from('office_vehicles')
      .select('id, price_usd')
      .is('deleted_at', null)
      .returns<{ id: string; price_usd: number | null }[]>(),
    currentRates(),
    priceRangeSlack(supabase),
  ])
  if (rowsError) {
    console.error('recalculateAllOfficePublicPrices:', rowsError.message)
    return `Oficina: no se pudieron leer las filas (${rowsError.message})`
  }
  let failed = 0
  for (const row of rows ?? []) {
    const { error } = await supabase
      .from('office_vehicles')
      .update(officeWrite(row, rates, slack?.office ?? null))
      .eq('id', row.id)
    if (error) {
      failed += 1
      console.error('recalculateAllOfficePublicPrices:', row.id, error.message)
    }
  }
  return recalcFailure(
    'Oficina',
    (rows ?? []).length,
    failed,
    rates == null || slack == null,
  )
}

// ── Disparadores por momento (doc §5.2) ─────────────────────────────────────

/**
 * Momento 1: se publicó una versión de fórmula → recalcula TODO ese origen.
 * Oficina no tiene fórmula (no-op a propósito): su base nunca depende de una
 * versión.
 */
export async function recalculatePublicPricesAfterFormulaPublish(
  source: ImportSource,
): Promise<void> {
  if (source === 'usa') {
    await recalculateAllUsaPublicPrices()
    return
  }
  if (source === 'china') {
    await recalculateAllChinaPublicPrices()
  }
}

/**
 * Momento 2: se movió un tipo de cambio → recalcula los TRES orígenes. Oficina
 * no corre fórmula ni depende de los TC para su base en dólares, pero el sello
 * de `web.vehiculos_oficina` compara `public_price_blue`/`public_price_official`
 * contra `app_settings` igual que el de USA y China: sin recalcularla, un
 * movimiento del dólar la dejaba en «Consultar precio» (con
 * `show_price_ranges` prendido) hasta reguardar cada ficha.
 *
 * Devuelve el texto de los fallos (de todos los orígenes, unidos) o `null`,
 * igual que `recalculatePublicPricesForOrigins`. Los dos callers (el dólar del
 * topbar y `updateQuoteSetting`) hoy no lo muestran — el TC ya quedó guardado
 * y cada fila fallida queda en «sin precio», nunca en un precio viejo —, pero
 * el `console.error` de cada fila sigue siendo el rastro.
 */
export async function recalculatePublicPricesAfterRateChange(): Promise<
  string | null
> {
  return recalculatePublicPricesForOrigins(['usa', 'china', 'office'])
}

/**
 * Recalcula el precio público de esos orígenes, ni más ni menos. Dos momentos
 * lo llaman desde `updateWebSettings`, y siempre en UNA sola llamada con la
 * unión de orígenes (así un origen nunca se recalcula dos veces por guardado):
 *
 * - cambió la holgura de uno o más orígenes: el sello de la vista no mira la
 *   holgura, así que sin este recálculo el rango viejo seguiría publicado hasta
 *   el próximo guardado de cada ficha;
 * - `show_price_ranges` pasó de `false` a `true`: mientras estuvo apagado la
 *   vista ignoraba el sello, y nada obligó a que existiera (filas cargadas por
 *   SQL, un seed, un backup). Prenderlo exige los tres orígenes sellados.
 *
 * Devuelve el texto de los fallos (de todos los orígenes, unidos), o `null`.
 */
export async function recalculatePublicPricesForOrigins(
  origins: readonly PublicPriceOrigin[],
): Promise<string | null> {
  const failures = await Promise.all(
    origins.map((origin) =>
      origin === 'usa'
        ? recalculateAllUsaPublicPrices()
        : origin === 'china'
          ? recalculateAllChinaPublicPrices()
          : recalculateAllOfficePublicPrices(),
    ),
  )
  const failed = failures.filter((f): f is string => f != null)
  return failed.length > 0 ? failed.join(' · ') : null
}
