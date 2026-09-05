'use client'

/**
 * Overlays HTML flotantes sobre el lienzo (hermanos de `EditorCanvas`, nunca
 * dentro del `Stage` de Konva): lectura de la selección y recordatorio de
 * atajos. Ninguno de los dos guarda estado propio — solo pintan lo que
 * `share-editor.tsx` ya calcula.
 */
export function SelectionInfoPill({
  width,
  height,
  x,
  y,
}: {
  width: number
  height: number
  x?: number
  y?: number
}) {
  return (
    <div className="pointer-events-none absolute right-3 bottom-3">
      <span className="rounded-full border border-(--color-line) bg-(--color-surface) px-2.5 py-1 font-mono text-[11px] whitespace-nowrap text-(--color-ink-soft) shadow-md">
        {Math.round(width)} × {Math.round(height)} px
        {x != null && y != null && (
          <>
            {' '}
            · x{Math.round(x)} y{Math.round(y)}
          </>
        )}
      </span>
    </div>
  )
}

export function KeyboardHintBanner() {
  return (
    <div className="pointer-events-none absolute top-3 left-3 hidden sm:block">
      <span className="rounded-full bg-(--color-surface)/80 px-2.5 py-1 text-[11px] text-(--color-ink-faint)">
        Rueda: zoom · mano: mover el lienzo · Supr: borrar la capa
      </span>
    </div>
  )
}
