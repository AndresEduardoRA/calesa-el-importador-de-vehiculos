'use client'

import { useState, useEffect, useCallback } from 'react'
import { Star, Pencil, X, ImageIcon, Check, Eye } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useReorderableList } from '@/components/ui/use-reorderable-list'
import {
  IMAGE_URL_COLUMNS,
  type ImageUrlColumn,
} from '@/features/vehiculos/lib/vehicle-images'
import { InlineError } from './inline-error'
import type { VehicleFormDefaults } from './types'

/** Miniatura de un slot seleccionado: ocupa el tile completo, con fallback si la URL falla. */
function SlotImage({ url, onClick }: { url: string; onClick: () => void }) {
  const [err, setErr] = useState(false)
  const [prevUrl, setPrevUrl] = useState(url)
  if (url !== prevUrl) {
    setPrevUrl(url)
    setErr(false)
  }

  if (err) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-(--color-surface-2) text-(--color-text-muted)">
        <ImageIcon size={20} />
      </div>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      draggable={false}
      onClick={onClick}
      onError={() => setErr(true)}
      className="h-full w-full cursor-zoom-in object-cover"
    />
  )
}

/** Vista ampliada de una imagen en overlay (estilo lightbox de Facebook). */
function Lightbox({ url, onClose }: { url: string; onClose: () => void }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        title="Cerrar"
        className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
      >
        <X size={20} />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt="Vista previa"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] max-w-[90vw] rounded-lg object-contain shadow-2xl"
      />
    </div>
  )
}

function SlotPreview({ url }: { url: string }) {
  const [err, setErr] = useState(false)
  const [prevUrl, setPrevUrl] = useState(url)
  if (url !== prevUrl) {
    setPrevUrl(url)
    setErr(false)
  }

  if (!url || err) {
    return null
  }

  try {
    if (new URL(url).protocol !== 'https:') {
      return null
    }
  } catch {
    return null
  }

  return (
    <div className="mt-2 overflow-hidden rounded border border-(--color-line) bg-(--color-surface-2)">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt="Vista previa"
        className="max-h-40 w-full object-contain"
        onError={() => setErr(true)}
      />
    </div>
  )
}

interface ImageGalleryProps {
  defaults: Pick<VehicleFormDefaults, ImageUrlColumn>
  fieldErrors?: Record<string, string>
  onClearError?: ((key: string) => void) | undefined
  /** Todas las URLs scrapeadas de Copart: habilita el selector "elegir 5". */
  allImages?: string[] | undefined
  /**
   * 'grid' (por defecto): grilla de 2-5 columnas, celdas `aspect-square`.
   * 'strip': tira horizontal compacta de miniaturas de ~80px, con los slots
   * vacíos al final — usada por el modal de vehículo de USA.
   */
  variant?: 'grid' | 'strip'
}

export function ImageGallery({
  defaults,
  fieldErrors = {},
  onClearError,
  allImages,
  variant = 'grid',
}: ImageGalleryProps) {
  const [images, setImages] = useState<string[]>([
    defaults.image_url ?? '',
    defaults.image_url_2 ?? '',
    defaults.image_url_3 ?? '',
    defaults.image_url_4 ?? '',
    defaults.image_url_5 ?? '',
  ])

  const { image_url, image_url_2, image_url_3, image_url_4, image_url_5 } =
    defaults
  // Sincroniza con los defaults cuando cambian, ajustando el estado durante
  // el render en vez de en un efecto.
  const [prevDefaults, setPrevDefaults] = useState({
    image_url,
    image_url_2,
    image_url_3,
    image_url_4,
    image_url_5,
  })
  if (
    image_url !== prevDefaults.image_url ||
    image_url_2 !== prevDefaults.image_url_2 ||
    image_url_3 !== prevDefaults.image_url_3 ||
    image_url_4 !== prevDefaults.image_url_4 ||
    image_url_5 !== prevDefaults.image_url_5
  ) {
    setPrevDefaults({
      image_url,
      image_url_2,
      image_url_3,
      image_url_4,
      image_url_5,
    })
    setImages([
      image_url ?? '',
      image_url_2 ?? '',
      image_url_3 ?? '',
      image_url_4 ?? '',
      image_url_5 ?? '',
    ])
  }

  // Per-slot edit state: index being edited and its draft value
  const [editIdx, setEditIdx] = useState<number | null>(null)
  const [editVal, setEditVal] = useState('')

  // Vista ampliada (lightbox) de una imagen
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)

  // Drag-and-drop
  const { overIndex, onDragStart, onDragOver, onDrop, onDragEnd } =
    useReorderableList(setImages)

  const selectedCount = images.filter(Boolean).length

  const update = useCallback(
    (i: number, val: string) => {
      setImages((prev) => {
        const n = [...prev]
        n[i] = val
        return n
      })
      onClearError?.(IMAGE_URL_COLUMNS[i]!)
    },
    [onClearError],
  )

  function makePrimary(i: number) {
    setImages((prev) => {
      const n = [...prev]
      ;[n[0], n[i]] = [n[i] ?? '', n[0] ?? '']
      return n
    })
  }

  // Selector "elegir 5" (Copart): alterna una URL scrapeada dentro/fuera de los 5 slots.
  function toggleFromPicker(url: string) {
    onClearError?.(IMAGE_URL_COLUMNS[0])
    setImages((prev) => {
      if (prev.includes(url)) {
        const n = prev.filter((u) => u !== url)
        while (n.length < 5) {
          n.push('')
        }
        return n
      }
      const firstEmpty = prev.findIndex((u) => !u)
      if (firstEmpty === -1) {
        return prev
      } // ya hay 5 seleccionadas
      const n = [...prev]
      n[firstEmpty] = url
      return n
    })
  }

  function remove(i: number) {
    setImages((prev) => {
      const n = prev.filter((_, idx) => idx !== i)
      while (n.length < 5) {
        n.push('')
      }
      return n
    })
    if (editIdx === i) {
      setEditIdx(null)
    }
  }

  function startEdit(i: number) {
    setEditIdx(i)
    setEditVal(images[i] ?? '')
  }

  function commitEdit(i: number) {
    update(i, editVal.trim())
    setEditIdx(null)
  }

  return (
    <div className="space-y-4">
      {/* Hidden inputs carry the ordered values for FormData */}
      {IMAGE_URL_COLUMNS.map((key, i) => (
        <input key={key} type="hidden" name={key} value={images[i]} />
      ))}

      {lightboxUrl && (
        <Lightbox url={lightboxUrl} onClose={() => setLightboxUrl(null)} />
      )}

      {/* ── Selector de fotos de Copart (estilo FB): clic para elegir hasta 5 ── */}
      {allImages && allImages.length > 0 && (
        <div className="space-y-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-(--color-text-muted)">
              Fotos de Copart — clic para elegir hasta 5
            </p>
            <span className="rounded-full bg-(--color-copper)/10 px-2 py-0.5 text-xs font-semibold text-(--color-copper)">
              {selectedCount}/5
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8">
            {allImages.map((url, idx) => {
              const pos = images.indexOf(url)
              const isSel = pos !== -1
              const full = selectedCount >= 5
              return (
                <div key={url + idx} className="group relative aspect-square">
                  <button
                    type="button"
                    onClick={() => toggleFromPicker(url)}
                    disabled={!isSel && full}
                    title={
                      isSel
                        ? 'Quitar de la selección'
                        : full
                          ? 'Ya elegiste 5 fotos'
                          : 'Añadir a la selección'
                    }
                    className={cn(
                      'relative h-full w-full overflow-hidden rounded-lg border-2 transition-all',
                      isSel
                        ? 'border-(--color-copper) shadow-md'
                        : 'border-transparent hover:border-(--color-copper)/50',
                      !isSel && full && 'cursor-not-allowed opacity-35',
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt=""
                      draggable={false}
                      className={cn(
                        'h-full w-full object-cover transition-transform duration-150 group-hover:scale-105',
                        isSel && 'brightness-95',
                      )}
                    />
                    {isSel && (
                      <div className="absolute inset-0 bg-(--color-copper)/10" />
                    )}
                    <span
                      className={cn(
                        'absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 text-xs font-bold shadow transition',
                        isSel
                          ? 'border-white bg-(--color-copper) text-white'
                          : 'border-white/80 bg-black/25 text-transparent group-hover:border-white',
                      )}
                    >
                      {isSel ? pos + 1 : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setLightboxUrl(url)
                    }}
                    title="Ver en grande"
                    className="absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/40 text-white opacity-0 transition-opacity hover:bg-black/60 group-hover:opacity-100"
                  >
                    <Eye size={13} />
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {variant === 'strip' && (
        <p className="text-xs text-(--color-ink-faint)">
          Arrastra para reordenar · ★ principal · máximo 5 imágenes
        </p>
      )}

      {/* ── Fotos seleccionadas: orden final (1 = principal), arrastra para reordenar ── */}
      <div
        className={cn(
          variant === 'strip'
            ? 'flex gap-2 overflow-x-auto pb-1'
            : 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5',
        )}
      >
        {images.map((url, i) => {
          const isPrimary = i === 0
          const isEmpty = !url
          const isEditing = editIdx === i
          const hasError = !!fieldErrors[IMAGE_URL_COLUMNS[i]!]
          const strip = variant === 'strip'

          return (
            <div
              key={i}
              title={url || undefined}
              className={strip ? 'shrink-0' : undefined}
            >
              <div
                draggable={!isEmpty && !isEditing}
                onDragStart={() => onDragStart(i)}
                onDragOver={(e) => onDragOver(e, i)}
                onDrop={(e) => onDrop(e, i)}
                onDragEnd={onDragEnd}
                className={cn(
                  'group relative overflow-hidden rounded-lg border-2 transition-colors',
                  !isEmpty &&
                    !isEditing &&
                    'cursor-grab active:cursor-grabbing',
                  isPrimary && !isEmpty
                    ? 'border-(--color-copper)'
                    : 'border-(--color-line)',
                  isEmpty && 'border-dashed',
                  overIndex === i && 'border-(--color-copper) bg-amber-50/20',
                  hasError && 'border-(--color-rust)',
                  strip && (isEditing ? 'h-auto w-56' : 'h-20 w-20'),
                )}
              >
                {isEditing ? (
                  /* ── Edit mode ─────────────────────────────────── */
                  <div className="space-y-2 bg-(--color-surface-2) p-2">
                    <p className="text-xs font-medium text-(--color-text-muted)">
                      {isPrimary ? 'Imagen principal' : `Imagen ${i + 1}`}
                    </p>
                    <input
                      type="url"
                      value={editVal}
                      onChange={(e) => setEditVal(e.target.value)}
                      className={cn(
                        'input w-full text-xs',
                        hasError && 'border-(--color-rust)',
                      )}
                      placeholder="https://cs.copart.com/…"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          commitEdit(i)
                        }
                        if (e.key === 'Escape') {
                          setEditIdx(null)
                        }
                      }}
                    />
                    {editVal && <SlotPreview url={editVal} />}
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => commitEdit(i)}
                        className="btn btn-copper btn-sm gap-1 px-2 py-1 text-xs"
                      >
                        <Check size={12} />
                        Guardar
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditIdx(null)}
                        className="btn btn-ghost btn-sm px-2 py-1 text-xs"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : isEmpty ? (
                  /* ── Empty slot ────────────────────────────────── */
                  <button
                    type="button"
                    onClick={() => startEdit(i)}
                    className={cn(
                      'flex w-full flex-col items-center justify-center gap-1 text-(--color-text-muted) hover:text-(--color-text)',
                      strip ? 'h-full' : 'aspect-square',
                    )}
                  >
                    <ImageIcon size={18} />
                    <span className="text-xs">Foto {i + 1}</span>
                  </button>
                ) : (
                  /* ── Filled slot ───────────────────────────────── */
                  <div
                    className={cn(
                      'relative',
                      strip ? 'h-full' : 'aspect-square',
                    )}
                  >
                    <SlotImage url={url} onClick={() => setLightboxUrl(url)} />

                    <span
                      className={cn(
                        'pointer-events-none absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-white shadow',
                        isPrimary ? 'bg-(--color-copper)' : 'bg-black/55',
                      )}
                    >
                      {i + 1}
                    </span>

                    {isPrimary ? (
                      <span
                        title="Imagen principal"
                        className="pointer-events-none absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-white shadow"
                      >
                        <Star size={11} fill="currentColor" />
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => makePrimary(i)}
                        title="Hacer principal"
                        className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity hover:bg-black/65 group-hover:opacity-100"
                      >
                        <Star size={11} />
                      </button>
                    )}

                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-end gap-1 bg-linear-to-t from-black/70 to-transparent p-1 opacity-0 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => startEdit(i)}
                        title="Editar URL"
                        className="rounded bg-white/10 p-1 text-white hover:bg-white/20"
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(i)}
                        title="Quitar"
                        className="rounded bg-white/10 p-1 text-red-300 hover:bg-white/20"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <InlineError message={fieldErrors[IMAGE_URL_COLUMNS[i]!]} />
            </div>
          )
        })}
      </div>
    </div>
  )
}
