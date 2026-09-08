import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import type { InboxBucketTone, InboxRowView } from '../../lib/inbox-buckets'
import { AdvanceButton } from './advance-button'

/**
 * Colores de la columna «qué falta», del prototipo: rust en el grupo
 * bloqueado, ámbar en aduana, tinta normal en embarques y pine en listo.
 * Todos son tokens `-ink` (o `--viz-status-warn`, que ya conmuta) porque acá
 * el hue pinta TEXTO — el hue base solo manda en el punto de la fase.
 */
const FALTA_CLASS: Record<InboxBucketTone, string> = {
  rust: 'text-(--color-rust-ink)',
  warn: 'text-(--viz-status-warn)',
  copper: 'text-(--color-ink-soft)',
  pine: 'text-(--color-pine-ink)',
}

/**
 * Una fila de la Bandeja: `título · ref · fase · qué falta · antigüedad ·
 * botón`, en la grilla de cuatro columnas del prototipo.
 *
 * **La fila entera navega a la ficha del vehículo** (`open: () =>
 * this.set('vehiculo')` en el prototipo). Se hace con un `<Link>` que cubre la
 * fila en vez de envolverla: envolver metería el botón de acción DENTRO de un
 * ancla, que no es HTML válido y rompe el teclado. Con la capa, el ancla es
 * real y focuseable, y la acción vive por encima en `z-10`.
 *
 * **Desvío declarado del prototipo**: ahí los grupos «Vencido en aduana» y
 * «Embarque por cerrar» tienen filas de ENTIDAD (`DUI 2026-C-105012 ·
 * Aduanera del Sur · 3 veh.`). Acá las cuatro filas son de vehículo, porque
 * §D/G6 pide que los cuatro grupos sean una partición de vehículos —ningún
 * vehículo en dos grupos— y con dos unidades distintas eso no se puede ni
 * enunciar. La entidad que lo demora no se pierde: viaja en la columna «qué
 * falta», y el botón lleva a ella.
 */
export function InboxRow({
  row,
  tone,
  canWriteDocuments,
  canAdvance,
  onAdvance,
}: {
  row: InboxRowView
  tone: InboxBucketTone
  canWriteDocuments: boolean
  canAdvance: boolean
  onAdvance: (
    vehicleId: string,
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
}) {
  const { action } = row

  return (
    <div className="relative grid grid-cols-[minmax(0,1.35fr)_minmax(0,1.5fr)_186px] items-center gap-4 border-b border-(--color-surface-3) px-4.5 py-3.5 transition-colors last:border-b-0 hover:bg-(--color-paper-soft) sm:grid-cols-[minmax(0,1.35fr)_minmax(0,1.05fr)_minmax(0,1.5fr)_186px]">
      <Link
        href={`/logistica/vehiculo/${row.vehicleId}`}
        aria-label={`Abrir ${row.title}`}
        className="absolute inset-0 rounded-none focus-visible:ring-2 focus-visible:ring-(--color-copper) focus-visible:outline-none"
      />

      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: row.phaseColor ?? 'var(--color-ink-faint)' }}
        />
        <div className="min-w-0">
          <div className="truncate text-[13.5px] font-semibold text-(--color-ink)">
            {row.title}
          </div>
          <div className="tabular truncate text-[11.5px] text-(--color-ink-faint)">
            {row.ref}
          </div>
        </div>
      </div>

      <div className="hidden min-w-0 truncate text-[12.5px] text-(--color-ink-soft) sm:block">
        {row.phase}
      </div>

      <div
        className={`min-w-0 truncate text-[13px] font-medium ${FALTA_CLASS[tone]}`}
        title={row.falta}
      >
        {row.falta}
      </div>

      <div className="flex items-center justify-end gap-2">
        <span
          className="tabular shrink-0 text-[11.5px] text-(--color-ink-faint)"
          title={row.ageTitle}
        >
          {row.age}
        </span>
        {action.kind === 'advance' ? (
          canAdvance ? (
            <AdvanceButton
              vehicleId={row.vehicleId}
              toStateId={action.toStateId}
              toStateName={action.toStateName}
              label={action.label}
              onAdvance={onAdvance}
            />
          ) : null
        ) : /* §E.4: el grupo se sigue viendo porque es diagnóstico; el botón
             que escribiría, no. */
        action.kind === 'upload' && !canWriteDocuments ? null : (
          <Link
            href={action.href}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 inline-flex h-8 max-w-[150px] items-center gap-1.5 rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 text-[12.5px] font-semibold text-(--color-ink-soft) transition-colors hover:bg-(--color-paper-soft)"
          >
            <span className="truncate">{action.label}</span>
            <ArrowRight size={12} className="shrink-0" />
          </Link>
        )}
      </div>
    </div>
  )
}
