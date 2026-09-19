'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import type { CoverItem } from '../article-form'

interface CoverSectionProps {
  saving: boolean
  coverItem: CoverItem | null
  coverError: string | null
  onFile: (file: File) => void
  onRemoveCover: () => void
}

/**
 * Portada con arrastrar y soltar además del selector de archivo de siempre
 * (`guias-plan.md` §3.a). `onFile` es el mismo camino para los dos: valida y
 * arma la vista previa `blob:` en `article-form.tsx` (commit diferido, no
 * toca Storage hasta guardar).
 */
export function CoverSection({
  saving,
  coverItem,
  coverError,
  onFile,
  onRemoveCover,
}: CoverSectionProps) {
  const [dragOver, setDragOver] = useState(false)

  function handleDrop(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (file) {
      onFile(file)
    }
  }

  return (
    <section className="flex flex-col gap-2 border-t border-(--color-line) pt-4">
      <div className="flex items-center justify-between">
        <p className="label mb-0">Portada</p>
        <span className="text-[10.5px] text-(--color-ink-faint)">16:9</span>
      </div>

      <label
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={cn(
          'flex aspect-video w-full cursor-pointer items-center justify-center overflow-hidden rounded-lg border',
          coverItem
            ? 'border-(--color-line)'
            : dragOver
              ? 'border-(--color-copper) bg-(--color-copper-soft)'
              : 'border-dashed border-(--color-line-strong) bg-(--color-paper-soft)',
        )}
      >
        <input
          type="file"
          accept="image/*"
          className="hidden"
          disabled={saving}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) {
              onFile(file)
            }
          }}
        />
        {coverItem ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverItem.kind === 'new' ? coverItem.preview : coverItem.url}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="text-center font-mono text-[11px] text-(--color-ink-faint)">
            arrastrá una imagen
            <br />o hacé clic
          </span>
        )}
      </label>

      {coverItem && (
        <button
          type="button"
          className="flex h-11 w-fit items-center self-start rounded-lg border border-(--color-line) px-2.5 text-[11.5px] text-(--color-rust-ink) lg:h-auto lg:py-1"
          onClick={onRemoveCover}
          disabled={saving}
        >
          Quitar portada
        </button>
      )}

      {coverError && (
        <span className="text-xs text-(--color-rust-ink)">{coverError}</span>
      )}
    </section>
  )
}
