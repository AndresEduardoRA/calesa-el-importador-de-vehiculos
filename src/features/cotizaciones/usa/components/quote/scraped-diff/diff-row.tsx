'use client'

import { SegmentedControl } from '@/components/ui/segmented-control'
import type { Choice, FieldChange } from '@/features/vehiculos/lib/scrape-merge'

/**
 * Una fila del diff: el campo, lo guardado → lo nuevo, y la elección. Sólo
 * presentación: el estado vive en `ScrapedVehicleModal`.
 */
export function DiffRow({
  change,
  choice,
  onChoose,
}: {
  change: FieldChange
  choice: Choice
  onChoose: (choice: Choice) => void
}) {
  const kept = choice === 'saved'
  return (
    <li
      data-testid="diff-row"
      data-field={change.key}
      data-choice={choice}
      className="grid gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center"
    >
      <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
        {change.label}
        {change.protectedByDefault && (
          <span
            className="badge"
            title="El nombre lo suele ajustar el asesor: se conserva el guardado salvo que elijas el nuevo."
          >
            Protegido
          </span>
        )}
        {change.identity && (
          <span
            className="badge badge-rust"
            title="Cambiar el VIN puede significar que es otro vehículo."
          >
            Identidad
          </span>
        )}
      </div>
      <div
        data-testid="diff-saved"
        className={
          change.fills
            ? 'min-w-0 text-sm'
            : kept
              ? 'min-w-0 break-words text-sm font-medium'
              : 'min-w-0 break-words text-sm text-(--color-ink-soft) line-through decoration-(--color-ink-faint)'
        }
      >
        {change.fills ? (
          <span className="text-(--color-ink-faint)">(vacío)</span>
        ) : (
          change.savedLabel
        )}
      </div>
      <div
        data-testid="diff-new"
        className={
          kept
            ? 'min-w-0 break-words text-sm text-(--color-ink-soft)'
            : 'min-w-0 break-words text-sm font-medium'
        }
      >
        <span aria-hidden className="mr-1.5 text-(--color-ink-faint)">
          →
        </span>
        {change.incomingLabel}
      </div>
      <SegmentedControl
        size="sm"
        ariaLabel={`${change.label}: qué valor queda`}
        value={choice}
        onChange={(v) => onChoose(v as Choice)}
        options={[
          { value: 'saved', label: 'Guardado' },
          { value: 'new', label: 'Nuevo' },
        ]}
      />
    </li>
  )
}
