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
import type {
  ChinaFormulaParams,
  DealerFormulaParams,
  QuoteRates,
  UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'

/**
 * Vehículo de referencia fijo para la vista previa antes/después de publicar.
 * Declarado UNA sola vez acá, no
 * leído de ninguna cotización real: tiene que dar el mismo resultado hoy y en
 * un año, y no puede depender de que exista una fila concreta en `quotes`.
 *
 * El orden de magnitud (20000) coincide a propósito con el que ya usa
 * `scripts/verify-formula-parity.ts` para su propio chequeo autocontenido —no
 * está "bendecido" como canónico por ese script, pero produce un CIF y unos
 * impuestos no triviales sin ser un caso límite, que es lo único que le pide
 * esta vista previa.
 *
 * No se exporta: el ejemplo en vivo del editor ya no usa un FOB fijo, sino la
 * unidad de ejemplo editable de `FormulaGrid` (ver `defaultSampleUnit` en
 * `configuracion/lib/quote-formula-rows.ts`). Esta constante quedó acotada al
 * antes/después de publicar, que es lo único que necesita un caso idéntico
 * entre las dos corridas.
 */
const REFERENCE_FOB_USD = 20000

/** Las cuatro filas que vale la pena comparar lado a lado: alcanza para ver
 * la FORMA del cambio sin reconstruir la tarjeta de resumen completa del
 * wizard. */
export interface FormulaPreviewTotals {
  totalUsd: number
  totalBob: number
  cif: number
  taxTotal: number
}

export interface FormulaPreview {
  before: FormulaPreviewTotals
  after: FormulaPreviewTotals
}

/**
 * Antes/después de publicar la fórmula USA, con la misma `rates` en los dos
 * lados: así el diff aísla exactamente el cambio de parámetros que se está
 * por publicar, sin que el tipo de cambio del día lo contamine.
 */
export function previewUsaFormula(
  oldParams: UsaFormulaParams,
  newParams: UsaFormulaParams,
  rates: QuoteRates,
): FormulaPreview {
  const before = computeQuote({
    ...defaultInputs(oldParams, rates),
    fob_or_msrp: REFERENCE_FOB_USD,
  })
  const after = computeQuote({
    ...defaultInputs(newParams, rates),
    fob_or_msrp: REFERENCE_FOB_USD,
  })
  return {
    before: {
      totalUsd: before.computed_total_usd,
      totalBob: before.computed_total_bob,
      cif: before.computed_cif,
      taxTotal: before.computed_tax_total,
    },
    after: {
      totalUsd: after.computed_total_usd,
      totalBob: after.computed_total_bob,
      cif: after.computed_cif,
      taxTotal: after.computed_tax_total,
    },
  }
}

export function previewChinaFormula(
  oldParams: ChinaFormulaParams,
  newParams: ChinaFormulaParams,
  rates: QuoteRates,
): FormulaPreview {
  const before = computeChinaQuote({
    ...defaultChinaInputs(oldParams, rates),
    fob_or_msrp: REFERENCE_FOB_USD,
  })
  const after = computeChinaQuote({
    ...defaultChinaInputs(newParams, rates),
    fob_or_msrp: REFERENCE_FOB_USD,
  })
  return {
    before: {
      totalUsd: before.total_usd,
      totalBob: before.total_bob,
      cif: before.poliza.computed_cif,
      taxTotal: before.poliza.computed_tax_total,
    },
    after: {
      totalUsd: after.total_usd,
      totalBob: after.total_bob,
      cif: after.poliza.computed_cif,
      taxTotal: after.poliza.computed_tax_total,
    },
  }
}

/**
 * Compra dealer USA: el mismo FOB de referencia como precio del dealer (sin
 * valor tabla, así la póliza sale de él) y contenedor de 20 pies. El total es el
 * expresado en paralelo, el que lee el Excel.
 */
export function previewDealerFormula(
  oldParams: DealerFormulaParams,
  newParams: DealerFormulaParams,
  rates: QuoteRates,
): FormulaPreview {
  const run = (params: DealerFormulaParams): FormulaPreviewTotals => {
    const c = computeDealerQuote({
      ...defaultDealerInputs(params, rates, 20),
      dealer_price: REFERENCE_FOB_USD,
    })
    return {
      totalUsd: c.total_usd_blue,
      totalBob: c.total_bob,
      cif: c.poliza.computed_cif,
      taxTotal: c.poliza.computed_tax_total,
    }
  }
  return { before: run(oldParams), after: run(newParams) }
}
