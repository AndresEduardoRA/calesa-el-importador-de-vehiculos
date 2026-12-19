import type { PartQuoteConfig } from '@/features/configuracion/lib/part-quote-config'
import { BoxRatesTable } from './box-rates-table'
import { BoxSizesTable } from './box-sizes-table'
import { BracketsTable } from './brackets-table'
import { QuoteSettingsCard } from './quote-settings-card'

/**
 * La sección **Repuestos** de `/configuracion/cotizacion` (B9 de
 * `docs/DECISIONES.md` › «Repuestos»): el factor de los importados y el recargo de
 * los locales, la logística por tramo de costo, la caja por tipo de pieza y los tamaños de
 * caja estándar. La
 * dibuja la página sólo a quien tiene `parts.quote_config.write`. Los valores se
 * cargan acá, a mano, igual que el Excel: ninguna migración los trae.
 */
export function PartQuoteConfigSection({
  config,
}: {
  config: PartQuoteConfig
}) {
  return (
    <section
      id="repuestos"
      aria-labelledby="repuestos-config-title"
      className="space-y-6"
    >
      <header>
        <h2 id="repuestos-config-title" className="m-0 text-lg font-semibold">
          Repuestos
        </h2>
        <p className="m-0 mt-1 text-sm text-(--color-ink-soft)">
          Lo que usa el cotizador de repuestos. Cada número se edita en su
          celda, como en la planilla.
        </p>
      </header>
      <QuoteSettingsCard current={config.current} history={config.history} />
      <BracketsTable brackets={config.brackets} />
      <BoxRatesTable boxRates={config.boxRates} partTypes={config.partTypes} />
      <BoxSizesTable boxSizes={config.boxSizes} />
    </section>
  )
}
