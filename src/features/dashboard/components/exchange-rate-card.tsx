import { Card } from '@/components/ui/ui'
import { DollarInputs } from '@/features/configuracion/components/subs/dollar-inputs'
import type { AppSettings } from '@/types/database'

/**
 * El tipo de cambio como elemento principal de una vista de inicio: `Card` a
 * ancho completo con `DollarInputs` en escala `hero`.
 *
 * Lo comparten el inicio de admin y el de owner, con presentación idéntica —
 * de ahí que exista como componente en vez de estar dos veces en línea. No
 * toca la lógica de guardado: `DollarInputs` sigue trayendo su propia acción
 * (`updateDollarRates`) y su `scale` solo cambia tipografía y tamaños.
 *
 * Renderiza su propio `lg:col-span-3` porque en las dos vistas ocupa una fila
 * entera de un grid de 3 columnas.
 */
export function ExchangeRateCard({
  settings,
}: {
  settings: AppSettings | null
}) {
  return (
    <Card className="p-5 lg:col-span-3 lg:p-6">
      {settings ? (
        <DollarInputs
          scale="hero"
          initialOfficial={settings.quote_official_dollar}
          initialBlue={settings.quote_blue_dollar}
          exchangeMode={
            (settings.quote_exchange_mode as 'official' | 'blue' | 'both') ??
            'both'
          }
        />
      ) : (
        <p className="text-sm text-(--color-ink-faint)">
          Sin configuración de dólar.
        </p>
      )}
    </Card>
  )
}
