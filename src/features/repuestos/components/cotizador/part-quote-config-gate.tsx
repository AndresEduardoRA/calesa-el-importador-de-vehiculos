import Link from 'next/link'
import type { ReactNode } from 'react'
import { Settings } from 'lucide-react'
import { Card } from '@/components/ui/ui'

/** El texto de la tarjeta: lo que dice el cotizador cuando no hay nada cargado. */
export const PART_QUOTE_NOT_CONFIGURED_TITLE =
  'Falta configurar el cotizador de repuestos'

/**
 * La tarjeta «Falta configurar el cotizador de repuestos» (B9 de
 * `docs/DECISIONES.md` › «Repuestos»). Es lo que muestra el cotizador mientras
 * `part_quote_settings` no tiene ninguna fila: sin el factor de los importados ni el
 * recargo de los locales no hay cuenta que hacer, y calcular con ceros daría
 * precios falsos.
 *
 * `canConfigure` (la clave `parts.quote_config.write`) decide si ofrece el enlace a
 * la sección «Repuestos» de `/configuracion/cotizacion` o manda a pedirlo.
 */
export function PartQuoteNotConfigured({
  canConfigure,
}: {
  canConfigure: boolean
}) {
  return (
    <Card className="mx-auto max-w-xl p-6 text-center">
      <div role="status" data-testid="part-quote-not-configured">
        <Settings
          size={28}
          aria-hidden
          className="mx-auto mb-3 text-(--color-ink-faint)"
        />
        <h2 className="m-0 text-base font-semibold">
          {PART_QUOTE_NOT_CONFIGURED_TITLE}
        </h2>
        <p className="m-0 mt-2 text-sm text-(--color-ink-soft)">
          Hace falta cargar el factor de los importados y el recargo de los
          locales para poder cotizar.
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
            Pedile a quien administra la configuración que lo cargue.
          </p>
        )}
      </div>
    </Card>
  )
}

/**
 * La puerta del cotizador de repuestos: con configuración deja pasar a los hijos, sin
 * ella muestra la tarjeta. La ruta del cotizador (B10) la usa con
 * `configured = isQuoteConfigured(config)`; está acá, con su test, porque el criterio
 * de B9 es que sin configuración se vea esta tarjeta.
 */
export function PartQuoteConfigGate({
  configured,
  canConfigure,
  children,
}: {
  configured: boolean
  canConfigure: boolean
  children: ReactNode
}) {
  return configured ? (
    <>{children}</>
  ) : (
    <PartQuoteNotConfigured canConfigure={canConfigure} />
  )
}
