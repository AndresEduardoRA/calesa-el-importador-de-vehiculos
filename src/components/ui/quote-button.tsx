import Link from 'next/link'
import { FileText } from 'lucide-react'

/**
 * Botón "Cotizar" de los quick-drawers (vehículos, catálogo China, catálogo
 * Oficina). Cuando el cotizador no tiene configuración/fórmula publicada
 * (`ready=false`) no se oculta ni queda como un botón muerto sin explicación:
 * se ve deshabilitado con el motivo debajo, mismo texto que la tarjeta de
 * error de `/cotizaciones/nuevo`, para no contradecirla.
 *
 * `label` cambia el texto («Cotizar» por defecto): la ficha dealer con dos precios
 * ofrece «Cotizar a precio nuevo» y «Cotizar a precio usado».
 */
export function QuoteButton({
  href,
  ready,
  label = 'Cotizar',
}: {
  href: string
  ready: boolean
  label?: string
}) {
  if (!ready) {
    return (
      <div className="space-y-1.5">
        <button
          type="button"
          disabled
          className="btn btn-primary w-full cursor-not-allowed justify-center gap-2 opacity-50"
        >
          <FileText size={13} /> {label}
        </button>
        <p className="text-center text-xs text-(--color-ink-faint)">
          No se encontró la configuración de costos. Pide al dueño que la
          inicialice en Configuración.
        </p>
      </div>
    )
  }
  return (
    <Link href={href} className="btn btn-primary w-full justify-center gap-2">
      <FileText size={13} /> {label}
    </Link>
  )
}
