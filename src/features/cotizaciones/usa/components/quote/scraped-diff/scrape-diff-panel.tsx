'use client'

import type {
  Choice,
  PhotoChoice,
  ScrapeMerge,
} from '@/features/vehiculos/lib/scrape-merge'
import { DiffRow } from './diff-row'
import { PhotoDiffRow } from './photo-diff-row'

/**
 * Qué cambia al actualizar un vehículo desde un scrape: una fila por campo que
 * cambia o se completa (guardado → nuevo, con la elección), la de fotos, lo que
 * quedó igual y lo que el scrape no trajo (se conserva). Sólo presentación: las
 * elecciones y el formulario que reflejan viven en `ScrapedVehicleModal`.
 */
export function ScrapeDiffPanel({
  merge,
  choices,
  photoChoice,
  vinWarning,
  onChoose,
  onChoosePhotos,
  onKeepAllSaved,
}: {
  merge: ScrapeMerge
  choices: Record<string, Choice>
  photoChoice: PhotoChoice
  vinWarning: string | null
  onChoose: (key: string, choice: Choice) => void
  onChoosePhotos: (choice: PhotoChoice) => void
  onKeepAllSaved: () => void
}) {
  const rows = merge.changes.length + (merge.photos ? 1 : 0)
  return (
    <section
      data-testid="scrape-diff"
      aria-label="Qué cambia con esta actualización"
      className="mb-6 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="kicker">
          {rows === 0
            ? 'Sin cambios con esta actualización'
            : `Qué cambia con esta actualización (${rows})`}
        </h3>
        {rows > 0 && (
          <button
            type="button"
            onClick={onKeepAllSaved}
            className="btn btn-ghost btn-sm"
          >
            Conservar todo lo guardado
          </button>
        )}
      </div>

      {vinWarning && (
        <p
          role="alert"
          data-testid="vin-warning"
          className="mt-3 rounded-md border border-(--color-rust-ink)/40 bg-(--color-rust-soft) px-3 py-2 text-sm text-(--color-rust-ink)"
        >
          {vinWarning}
        </p>
      )}

      {rows > 0 && (
        <ul className="m-0 mt-2 list-none divide-y divide-(--color-line) p-0">
          {merge.changes.map((change) => (
            <DiffRow
              key={change.key}
              change={change}
              choice={choices[change.key] ?? change.defaultChoice}
              onChoose={(choice) => onChoose(change.key, choice)}
            />
          ))}
          {merge.photos && (
            <PhotoDiffRow
              photos={merge.photos}
              choice={photoChoice}
              onChoose={onChoosePhotos}
            />
          )}
        </ul>
      )}

      <div className="mt-3 space-y-1 text-xs text-(--color-ink-soft)">
        {merge.unchanged.length > 0 && (
          <p data-testid="diff-unchanged">
            Sin cambios ({merge.unchanged.length}): {merge.unchanged.join(', ')}
            .
          </p>
        )}
        {merge.missing.length > 0 && (
          <p data-testid="diff-missing">
            No vino en el scrape, se conserva lo guardado:{' '}
            {merge.missing.join(', ')}.
          </p>
        )}
        <p>
          Lo que el scrape nunca trae (cilindros, estado de la subasta, nota,
          zona del yard…) tampoco se toca.
        </p>
      </div>
    </section>
  )
}
