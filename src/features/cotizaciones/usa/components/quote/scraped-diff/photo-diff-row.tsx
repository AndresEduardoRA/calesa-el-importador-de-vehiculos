'use client'

import { SegmentedControl } from '@/components/ui/segmented-control'
import type {
  PhotoChoice,
  PhotoMerge,
} from '@/features/vehiculos/lib/scrape-merge'

function Strip({ urls, label }: { urls: readonly string[]; label: string }) {
  if (urls.length === 0) {
    return <span className="text-sm text-(--color-ink-faint)">—</span>
  }
  return (
    <div className="flex flex-wrap gap-1.5" aria-label={label}>
      {urls.map((url) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={url}
          src={url}
          alt=""
          className="h-10 w-14 rounded border border-(--color-line) bg-(--color-surface-2) object-cover"
        />
      ))}
    </div>
  )
}

/**
 * La fila de fotos del diff. Las guardadas nunca se pierden en silencio: por
 * defecto se conservan y las nuevas llenan los slots libres; lo que «sólo las del
 * scrape» descartaría se muestra aquí, miniatura por miniatura.
 */
export function PhotoDiffRow({
  photos,
  choice,
  onChoose,
}: {
  photos: PhotoMerge
  choice: PhotoChoice
  onChoose: (choice: PhotoChoice) => void
}) {
  const result = photos[choice]
  const dropped = photos.saved.filter((u) => !result.includes(u))
  const added = result.filter((u) => !photos.saved.includes(u))
  return (
    <li
      data-testid="diff-row"
      data-field="photos"
      data-choice={choice}
      className="grid gap-x-3 gap-y-2 py-2.5 sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-start"
    >
      <div className="text-sm font-medium">Fotos</div>
      <div className="min-w-0 space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <p className="mb-1 text-xs text-(--color-ink-faint)">Guardadas</p>
            <Strip urls={photos.saved} label="Fotos guardadas" />
          </div>
          <div>
            <p className="mb-1 text-xs text-(--color-ink-faint)">Quedan</p>
            <Strip urls={result} label="Fotos que quedan" />
          </div>
        </div>
        <p
          data-testid="photo-summary"
          className="text-xs text-(--color-ink-soft)"
        >
          {added.length === 0
            ? ''
            : added.length === 1
              ? 'Se suma 1 foto nueva. '
              : `Se suman ${added.length} fotos nuevas. `}
          {dropped.length === 0
            ? 'No se descarta ninguna guardada.'
            : dropped.length === 1
              ? 'Se descarta 1 guardada.'
              : `Se descartan ${dropped.length} guardadas.`}
          {dropped.length === 0 && photos.lost.length > 0
            ? ` «Sólo las del scrape» descartaría ${photos.lost.length}.`
            : ''}
        </p>
        {dropped.length > 0 && (
          <div data-testid="photo-dropped">
            <p className="mb-1 text-xs text-(--color-rust-ink)">Se descartan</p>
            <Strip urls={dropped} label="Fotos descartadas" />
          </div>
        )}
        <SegmentedControl
          size="sm"
          ariaLabel="Fotos: qué queda"
          value={choice}
          onChange={(v) => onChoose(v as PhotoChoice)}
          options={[
            { value: 'saved', label: 'Sólo guardadas' },
            { value: 'proposed', label: 'Guardadas + nuevas' },
            { value: 'scrape', label: 'Sólo las del scrape' },
          ]}
        />
      </div>
    </li>
  )
}
