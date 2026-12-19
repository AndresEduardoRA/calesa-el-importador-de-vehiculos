'use client'

import Link from 'next/link'
import { Calculator } from 'lucide-react'
import { withReturnTo } from '@/lib/return-to'
import { useCurrentReturnTo } from '@/hooks/use-return-to'

/**
 * «Cotizar repuestos»: abre el cotizador **con el proyecto y con `returnTo`** (la URL de
 * esta pantalla, con su drawer y sus filtros), así que guardar vuelve de donde se salió
 * (.claude/rules/ui.md, «Volver al contexto anterior»). Sólo se monta con `parts.quote.write`: sin
 * la clave no hay botón, no un botón deshabilitado.
 */
export function CotizarRepuestosButton({
  projectId,
  disabledReason,
}: {
  projectId: string
  /** Un proyecto cerrado no se cotiza: la base lo rechaza; acá se dice por qué. */
  disabledReason?: string
}) {
  const returnTo = useCurrentReturnTo()
  if (disabledReason) {
    return (
      <span
        title={disabledReason}
        aria-disabled="true"
        className="btn btn-sm cursor-not-allowed opacity-50"
      >
        <Calculator size={14} aria-hidden /> Cotizar repuestos
      </span>
    )
  }
  return (
    <Link
      href={withReturnTo(
        `/cotizaciones-repuestos/nuevo?proyecto=${projectId}`,
        returnTo,
      )}
      className="btn btn-copper btn-sm"
      data-testid="cotizar-repuestos"
    >
      <Calculator size={14} aria-hidden /> Cotizar repuestos
    </Link>
  )
}
