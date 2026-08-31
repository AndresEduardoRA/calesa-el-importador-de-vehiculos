import { Card } from '@/components/ui/ui'
import { fmtBob, fmtUsd } from '@/lib/utils'
import {
  computeQuote,
  defaultInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import {
  computeChinaQuote,
  defaultChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import { REFERENCE_FOB_USD } from '@/features/cotizaciones/lib/formula-preview'
import type {
  ChinaFormulaParams,
  QuoteRates,
  UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`
}

function usaSteps(values: UsaFormulaParams, rates: QuoteRates): string[] {
  const computed = computeQuote({
    ...defaultInputs(values, rates),
    fob_or_msrp: REFERENCE_FOB_USD,
  })
  const { fob_base, insurance, freight, fixed_costs } = computed.breakdown
  const cifPlusGa = computed.computed_cif + computed.computed_tax_ga
  const usaSideCosts =
    computed.computed_total_usd -
    computed.computed_tax_total -
    computed.computed_policy
  const taxAndPolicy = computed.computed_tax_total + computed.computed_policy

  return [
    `Partimos de un vehículo de referencia con FOB de ${fmtUsd(REFERENCE_FOB_USD)}. Antes que nada, ese valor se multiplica por el factor DP de gasolina (hoy ${values.quote_gasoline_dp_factor}): FOB ajustado = ${fmtUsd(fob_base)}. (Si no hubiera FOB cargado, se usaría el valor de la subasta en su lugar.)`,
    `El seguro sale de ese FOB YA ajustado, no del original: ${fmtUsd(fob_base)} × ${fmtPct(values.quote_sure_percent)} = ${fmtUsd(insurance)}.`,
    `El CIF (el vehículo puesto en Bolivia, antes de impuestos) es el FOB ajustado más el seguro, más el flete marítimo (${fmtUsd(freight)}) y los tres costos fijos —gastos PTO, gastos garaje y utilidad, juntos ${fmtUsd(fixed_costs)}—: ${fmtUsd(fob_base)} + ${fmtUsd(insurance)} + ${fmtUsd(freight)} + ${fmtUsd(fixed_costs)} = ${fmtUsd(computed.computed_cif)}.`,
    `El primer impuesto, GA, sale del CIF: ${fmtUsd(computed.computed_cif)} × ${fmtPct(values.quote_ga_percent)} = ${fmtUsd(computed.computed_tax_ga)}.`,
    `Acá está la parte que casi nadie ve: el ICE y el IVA NO salen del CIF solo, salen del CIF más el GA ya sumado (${fmtUsd(cifPlusGa)}). ICE = ${fmtUsd(cifPlusGa)} × ${fmtPct(values.quote_ice_percent)} = ${fmtUsd(computed.computed_tax_ice)}. IVA = ${fmtUsd(cifPlusGa)} × ${fmtPct(values.quote_iva_percent)} = ${fmtUsd(computed.computed_tax_iva)}. Impuestos totales: ${fmtUsd(computed.computed_tax_total)}.`,
    `Aparte de los impuestos se suman los gastos fijos de despacho —la póliza: factura de garaje, agencia, gas y SAO, factura de ventas y almacenaje—: ${fmtUsd(computed.computed_policy)}.`,
    `Del lado de Estados Unidos se suman comisión, documentación y, si hubiera subasta cargada, también fees, transferencia, grúa y transporte. En este ejemplo (sin subasta, sólo FOB) son ${fmtUsd(usaSideCosts)}.`,
    `Acá están los dos tipos de cambio, la parte que más se confunde: los costos del lado de Estados Unidos (${fmtUsd(usaSideCosts)}) se convierten a bolivianos al tipo de cambio PARALELO (hoy ${rates.blue_dollar}), y los impuestos más la póliza (${fmtUsd(taxAndPolicy)}) se convierten al tipo de cambio OFICIAL (hoy ${rates.official_dollar}). Total: ${fmtBob(computed.computed_total_bob)}. No es un solo tipo de cambio aplicado a todo: son dos montos en dólares, cada uno convertido con el suyo, y recién ahí sumados.`,
    `La garantía de participación se calcula aparte, sobre la subasta —no sobre el FOB—: en este ejemplo, sin subasta cargada, sería ${fmtUsd(computed.computed_participation_guarantee)}. Nunca se suma a ningún total: es sólo informativa.`,
    `Los modos Oficial, Paralelo y Ambos (este último recién habilitado) sólo deciden qué número se muestra en pantalla: Oficial muestra el total en dólares oficial (${fmtUsd(computed.computed_total_usd)}), Paralelo el mismo total expresado como si todo se hubiera pagado al paralelo (${fmtUsd(computed.computed_total_usd_blue)}), y Ambos los dos juntos. El total en bolivianos que se guarda en la cotización (${fmtBob(computed.computed_total_bob)}) se calcula siempre igual, sin importar qué modo esté elegido.`,
  ]
}

function chinaSteps(values: ChinaFormulaParams, rates: QuoteRates): string[] {
  const computed = computeChinaQuote({
    ...defaultChinaInputs(values, rates),
    fob_or_msrp: REFERENCE_FOB_USD,
  })
  const { poliza } = computed
  const { fob_base, insurance, freight, fixed_costs } = poliza.breakdown
  const cifPlusGa = poliza.computed_cif + poliza.computed_tax_ga

  return [
    `Partimos de una compra en China de referencia de ${fmtUsd(REFERENCE_FOB_USD)}. Se multiplica por el factor DP de gasolina (hoy ${values.quote_gasoline_dp_factor}) antes que nada: base ajustada = ${fmtUsd(fob_base)}.`,
    `El seguro sale de esa base YA ajustada, no del valor original: ${fmtUsd(fob_base)} × ${fmtPct(values.quote_sure_percent)} = ${fmtUsd(insurance)}.`,
    `El CIF es la base ajustada más el seguro, más el flete marítimo (${fmtUsd(freight)}) y los tres costos fijos —gastos PTO, gastos garaje y utilidad, juntos ${fmtUsd(fixed_costs)}—: ${fmtUsd(fob_base)} + ${fmtUsd(insurance)} + ${fmtUsd(freight)} + ${fmtUsd(fixed_costs)} = ${fmtUsd(poliza.computed_cif)}.`,
    `El primer impuesto, GA, sale del CIF: ${fmtUsd(poliza.computed_cif)} × ${fmtPct(values.quote_china_ga_percent)} = ${fmtUsd(poliza.computed_tax_ga)}.`,
    `El ICE y el IVA salen del CIF más el GA ya sumado (${fmtUsd(cifPlusGa)}), no del CIF solo. ICE = ${fmtUsd(cifPlusGa)} × ${fmtPct(values.quote_china_ice_percent)} = ${fmtUsd(poliza.computed_tax_ice)}. IVA = ${fmtUsd(cifPlusGa)} × ${fmtPct(values.quote_china_iva_percent)} = ${fmtUsd(poliza.computed_tax_iva)}. Impuestos totales: ${fmtUsd(poliza.computed_tax_total)}.`,
    `Aparte de los impuestos se suman los gastos fijos de despacho —la póliza: factura de garaje, agencia, gas y SAO, factura de ventas y almacenaje—: ${fmtUsd(poliza.computed_policy)}. Impuestos más póliza: ${fmtUsd(computed.poliza_usd)}, y ese monto se convierte a bolivianos al tipo de cambio oficial.`,
    `La transferencia se calcula sobre la compra más los documentos de exportación: (${fmtUsd(REFERENCE_FOB_USD)} + ${fmtUsd(values.quote_china_export_docs)}) × ${fmtPct(values.quote_transfer_percent)} = ${fmtUsd(computed.transfer)}.`,
    `Los demás gastos —documentos de exportación, la transferencia recién calculada, grúa, transporte, comisión y documentos de ingreso— se pagan al tipo de cambio paralelo: en total ${fmtUsd(computed.parallel_total)}.`,
    `Acá están los dos tipos de cambio: la compra (${fmtUsd(REFERENCE_FOB_USD)}) y esos gastos (${fmtUsd(computed.parallel_total)}) se convierten al tipo de cambio PARALELO (hoy ${rates.blue_dollar}); los impuestos más la póliza (${fmtUsd(computed.poliza_usd)}) se convierten al tipo de cambio OFICIAL (hoy ${rates.official_dollar}). Total: ${fmtBob(computed.total_bob)}. No es un solo tipo de cambio aplicado a todo: son montos en dólares distintos, cada uno convertido con el suyo, y recién ahí sumados.`,
    `China no muestra el selector Oficial / Paralelo / Ambos en el cotizador —queda oculto—, pero por debajo existen las mismas dos formas de expresar el total en dólares. El total en bolivianos que se guarda en la cotización (${fmtBob(computed.total_bob)}) se calcula siempre igual.`,
  ]
}

/**
 * Recorrido de principio a fin del cálculo, con un ejemplo numérico EN VIVO:
 * corre `computeQuote`/`computeChinaQuote` de verdad con los valores actuales
 * del editor (borrador o publicada) y un FOB de referencia fijo
 * (`REFERENCE_FOB_USD`, el mismo que usa la vista previa de publicación), así
 * que no puede desincronizarse del cálculo real — y se actualiza solo
 * mientras se edita un parámetro.
 */
export function FormulaWalkthrough({
  source,
  values,
  rates,
}: {
  source: 'usa' | 'china'
  values: Record<string, number>
  rates: QuoteRates | null
}) {
  if (!rates) {
    return null
  }
  const steps =
    source === 'usa'
      ? usaSteps(values as UsaFormulaParams, rates)
      : chinaSteps(values as ChinaFormulaParams, rates)

  return (
    <Card className="space-y-3 p-5">
      <p className="text-sm font-semibold">
        Cómo se arma el total, de principio a fin
      </p>
      <p className="text-xs text-(--color-ink-faint)">
        Ejemplo con un {source === 'usa' ? 'FOB' : 'precio de compra'} de{' '}
        {fmtUsd(REFERENCE_FOB_USD)}, calculado con los valores que están
        cargados ahora mismo en el editor de abajo.
      </p>
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        {steps.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
    </Card>
  )
}
