import Link from 'next/link'
import { ChevronRight } from 'lucide-react'

export interface LogisticsBreadcrumbSegment {
  label: string
  /** `null` = tramo actual, no clickeable. */
  href: string | null
}

/**
 * Breadcrumb del explorador de carpetas de `/logistica` (Fase 5). No hay
 * ningún breadcrumb en el repo para replicar (ver Fase 0) — esto es
 * composición de piezas que ya existen: mismos tokens de color que
 * `LogisticaSubNav`/`BackLink` (`--color-ink-faint` inactivo,
 * `--color-copper` activo/hover), sin clase ni componente nuevo a nivel de
 * diseño.
 *
 * Cada `href` ya viene armado por el caller con
 * `buildLogisticsQueryString` — preserva el filtro compartido (q/dias/
 * embarque/declaracion/aforo/docs/orden) al saltar de nivel, y fija
 * `vista=lista` en el tramo raíz porque el tablero no tiene equivalente
 * dentro de una carpeta.
 */
export function LogisticsBreadcrumb({
  segments,
}: {
  segments: LogisticsBreadcrumbSegment[]
}) {
  return (
    <nav
      aria-label="Ubicación en logística"
      className="flex flex-wrap items-center gap-1 text-sm"
    >
      {segments.map((segment, i) => (
        <span key={`${segment.label}-${i}`} className="flex items-center gap-1">
          {i > 0 && (
            <ChevronRight size={13} className="text-(--color-ink-faint)" />
          )}
          {segment.href ? (
            <Link
              href={segment.href}
              className="text-(--color-ink-faint) hover:text-(--color-copper)"
            >
              {segment.label}
            </Link>
          ) : (
            <span className="font-medium text-(--color-ink)">
              {segment.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  )
}
