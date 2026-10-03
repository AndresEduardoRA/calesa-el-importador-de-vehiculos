import Link from 'next/link'
import { Settings } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import type { PartCurrency } from '@/types/database'

/**
 * «Falta configurar en BOB»: el cotizador está configurado, pero la moneda elegida no
 * tiene NADA cargado (ni un tramo de logística, ni una caja por tipo, ni un tamaño). Una
 * cotización usa sólo la configuración de su moneda y nunca convierte, así que no hay
 * con qué calcular; se vuelve a la otra moneda o se carga ésta. Es el mismo criterio que
 * `create_part_quote` (HINT `moneda_sin_configurar`).
 */
export function QuoteCurrencyNotConfigured({
  currency,
  canConfigure,
}: {
  currency: PartCurrency
  canConfigure: boolean
}) {
  return (
    <Card className="mx-auto max-w-xl p-6 text-center">
      <div role="status" data-testid="part-quote-currency-not-configured">
        <Settings
          size={28}
          aria-hidden
          className="mx-auto mb-3 text-(--color-ink-faint)"
        />
        <h2 className="m-0 text-base font-semibold">
          Falta configurar en {currency}
        </h2>
        <p className="m-0 mt-2 text-sm text-(--color-ink-soft)">
          No hay tramos de logística, cajas ni tamaños de caja en {currency}.
          Una cotización usa sólo la configuración de su moneda y nunca
          convierte: cargá la de {currency} o cotizá en la otra moneda.
        </p>
        {canConfigure ? (
          <Link
            href="/configuracion/cotizacion#repuestos"
            className="btn btn-copper btn-sm mt-4"
          >
            Configurar el cotizador
          </Link>
        ) : (
          <p className="m-0 mt-4 text-xs text-(--color-ink-faint)">
            Pedile a quien administra la configuración que la cargue.
          </p>
        )}
      </div>
    </Card>
  )
}
