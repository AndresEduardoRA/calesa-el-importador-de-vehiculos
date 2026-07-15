'use client'

import { useRef, useState, useEffect, useCallback } from 'react'

const MIN_YEAR = 2025
import { cn } from '@/lib/utils'
import { Card, Field } from '@/components/ui/ui'
import { Star, Pencil, X, ImageIcon, Check, Eye } from 'lucide-react'
import { VehicleAuctionCard } from './VehicleAuctionCard'

export type VehicleFormDefaults = Partial<{
  lot: string | undefined
  name: string | undefined
  vin: string | undefined
  year: string | undefined
  transmission: string | undefined
  color: string | undefined
  mileage: string | undefined
  location: string | undefined
  engine_type: string | undefined
  cylinders: string | undefined
  drivetrain: string | undefined
  fuel_type: string | undefined
  has_key: string | undefined // "true" | "false" | ""
  title_code: string | undefined
  run_and_drive: string | undefined // "true" | "false" | ""
  image_url: string | undefined
  image_url_2: string | undefined
  image_url_3: string | undefined
  image_url_4: string | undefined
  image_url_5: string | undefined
  /** Todas las URLs scrapeadas de Copart (para el selector "elegir 5"). */
  all_images: string[] | undefined
  auction_date: string | undefined
  auction_end_at: string | undefined
  auction_note: string | undefined
  sale_status: string | undefined
  sale_flags: string[] | undefined
  buy_now_price: string | undefined
  estimated_retail_value: string | undefined
  primary_damage: string | undefined
  secondary_damage: string | undefined
  vehicle_type: string | undefined
  body_style: string | undefined
  /** Enlace de origen (URL de Copart). */
  source_url: string | undefined
  /** Zona horaria IANA del yard (origen de la hora escrapeada). */
  yard_time_zone: string | undefined
}>

function InlineError({ message }: { message?: string | undefined }) {
  if (!message) {
    return null
  }
  return <p className="mt-1 text-xs text-(--color-rust)">{message}</p>
}

interface Props {
  defaults?: VehicleFormDefaults
  fieldErrors?: Record<string, string>
  onClearError?: ((key: string) => void) | undefined
  onIgnoreIncomplete?: (() => void) | undefined
  warnEmpty?: boolean | undefined
  /**
   * "manual": alta manual — solo lo esencial (nombre, enlace, subasta, lote);
   * el resto va dentro de "Datos avanzados". "full" (por defecto): todo visible.
   */
  mode?: 'full' | 'manual'
}

/** Envuelve las secciones secundarias en un desplegable "Datos avanzados" en modo manual. */
function AdvancedSection({
  collapse,
  children,
}: {
  collapse: boolean
  children: React.ReactNode
}) {
  if (!collapse) {
    return <>{children}</>
  }
  return (
    <details className="rounded-lg border border-(--color-line) bg-(--color-surface-2) [&[open]>summary]:mb-2">
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-(--color-ink-soft) select-none">
        Datos avanzados
      </summary>
      <div className="space-y-6 px-2 pb-2">{children}</div>
    </details>
  )
}

const WARN_KEYS = [
  'year',
  'mileage',
  'engine_type',
  'color',
  'transmission',
  'title_code',
  'run_and_drive',
  'primary_damage',
  'has_key',
] as const

// ─── Image gallery ────────────────────────────────────────────────────────────

const IMAGE_KEYS = [
  'image_url',
  'image_url_2',
  'image_url_3',
  'image_url_4',
  'image_url_5',
] as const

type ImageKey = (typeof IMAGE_KEYS)[number]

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
  defaults: Pick<VehicleFormDefaults, ImageKey>
  fieldErrors?: Record<string, string>
  onClearError?: ((key: string) => void) | undefined
  /** Todas las URLs scrapeadas de Copart: habilita el selector "elegir 5". */
  allImages?: string[] | undefined
}

function ImageGallery({
  defaults,
  fieldErrors = {},
  onClearError,
  allImages,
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
  const dragFrom = useRef<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)

  const selectedCount = images.filter(Boolean).length

  const update = useCallback(
    (i: number, val: string) => {
      setImages((prev) => {
        const n = [...prev]
        n[i] = val
        return n
      })
      onClearError?.(IMAGE_KEYS[i]!)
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
    onClearError?.(IMAGE_KEYS[0])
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

  function handleDragStart(i: number) {
    dragFrom.current = i
  }

  function handleDragOver(e: React.DragEvent, i: number) {
    e.preventDefault()
    setDragOver(i)
  }

  function handleDrop(i: number) {
    const from = dragFrom.current
    setDragOver(null)
    if (from === null || from === i) {
      return
    }
    setImages((prev) => {
      const n = [...prev]
      const [moved] = n.splice(from, 1)
      if (moved === undefined) {
        return prev
      }
      n.splice(i, 0, moved)
      return n
    })
    dragFrom.current = null
  }

  function handleDragEnd() {
    dragFrom.current = null
    setDragOver(null)
  }

  return (
    <div className="space-y-4">
      {/* Hidden inputs carry the ordered values for FormData */}
      {IMAGE_KEYS.map((key, i) => (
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

      {/* ── Fotos seleccionadas: orden final (1 = principal), arrastra para reordenar ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
        {images.map((url, i) => {
          const isPrimary = i === 0
          const isEmpty = !url
          const isEditing = editIdx === i
          const hasError = !!fieldErrors[IMAGE_KEYS[i]!]

          return (
            <div key={i} title={url || undefined}>
              <div
                draggable={!isEmpty && !isEditing}
                onDragStart={() => handleDragStart(i)}
                onDragOver={(e) => handleDragOver(e, i)}
                onDrop={() => handleDrop(i)}
                onDragEnd={handleDragEnd}
                className={cn(
                  'group relative overflow-hidden rounded-lg border-2 transition-colors',
                  !isEmpty &&
                    !isEditing &&
                    'cursor-grab active:cursor-grabbing',
                  isPrimary && !isEmpty
                    ? 'border-(--color-copper)'
                    : 'border-(--color-line)',
                  isEmpty && 'border-dashed',
                  dragOver === i && 'border-(--color-copper) bg-amber-50/20',
                  hasError && 'border-(--color-rust)',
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
                    className="flex aspect-square w-full flex-col items-center justify-center gap-1 text-(--color-text-muted) hover:text-(--color-text)"
                  >
                    <ImageIcon size={18} />
                    <span className="text-xs">Foto {i + 1}</span>
                  </button>
                ) : (
                  /* ── Filled slot ───────────────────────────────── */
                  <div className="relative aspect-square">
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
              <InlineError message={fieldErrors[IMAGE_KEYS[i]!]} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Main form cards component ────────────────────────────────────────────────

export function VehicleFormCards({
  defaults = {},
  fieldErrors = {},
  onClearError,
  onIgnoreIncomplete,
  warnEmpty = false,
  mode = 'full',
}: Props) {
  const isManual = mode === 'manual'
  const [warnedFields, setWarnedFields] = useState<Set<string>>(() => {
    if (!warnEmpty) {
      return new Set<string>()
    }
    const warned = new Set<string>()
    for (const key of WARN_KEYS) {
      if (!defaults[key as keyof VehicleFormDefaults]) {
        warned.add(key)
      }
    }
    return warned
  })

  const [localYearError, setLocalYearError] = useState<string | null>(null)

  const clearWarn = useCallback((key: string) => {
    setWarnedFields((prev) => {
      if (!prev.has(key)) {
        return prev
      }
      const next = new Set(prev)
      next.delete(key)
      return next
    })
  }, [])

  const err = (key: string) => fieldErrors[key]

  const inputCls = (key: string) =>
    cn(
      'input',
      fieldErrors[key]
        ? 'border-(--color-rust)'
        : warnedFields.has(key)
          ? 'border-orange-400 dark:border-orange-600'
          : '',
    )

  const selectWarnCls = (key: string) =>
    cn(
      'select',
      warnedFields.has(key) ? 'border-orange-400 dark:border-orange-600' : '',
    )

  const clearOn = (key: string) => () => {
    onClearError?.(key)
    clearWarn(key)
  }

  const combinedYearError = fieldErrors.year || localYearError || undefined

  const showIncompleteBanner =
    warnEmpty && !!onIgnoreIncomplete && warnedFields.size > 0

  // Campos de identidad secundarios: en línea (modo full) o dentro de "Datos avanzados" (manual).
  const identityFields = (
    <>
      <Field label="Año">
        <input
          name="year"
          type="number"
          defaultValue={defaults.year}
          className={cn(
            'input',
            combinedYearError
              ? 'border-(--color-rust)'
              : warnedFields.has('year')
                ? 'border-orange-400 dark:border-orange-600'
                : '',
          )}
          onChange={(e) => {
            clearOn('year')()
            setLocalYearError(null)
            const yr = parseInt(e.target.value, 10)
            if (!isNaN(yr) && yr < MIN_YEAR) {
              setLocalYearError(
                `Año ${yr} no permitido. Solo vehículos del año ${MIN_YEAR} en adelante.`,
              )
            }
          }}
        />
        <InlineError message={combinedYearError} />
      </Field>
      <Field label="Color">
        <input
          name="color"
          defaultValue={defaults.color}
          className={inputCls('color')}
          onChange={clearOn('color')}
        />
      </Field>
      <Field label="Tipo de vehículo">
        <input
          name="vehicle_type"
          defaultValue={defaults.vehicle_type}
          placeholder="Automobile, Motorcycle…"
          className="input"
        />
      </Field>
      <Field label="Carrocería (Body style)">
        <input
          name="body_style"
          defaultValue={defaults.body_style}
          placeholder="SUV, Sedan, Coupe…"
          className="input"
        />
      </Field>
      <Field label="VIN / Nº de chasis">
        <input
          name="vin"
          defaultValue={defaults.vin}
          placeholder="1HGCM82633A004352"
          className={inputCls('vin')}
          onChange={clearOn('vin')}
        />
        <InlineError message={err('vin')} />
      </Field>
    </>
  )

  return (
    <>
      {showIncompleteBanner && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2.5 text-sm dark:border-orange-700 dark:bg-orange-950/20">
          <span className="text-orange-700 dark:text-orange-400">
            Algunos campos importantes están vacíos — se muestran en naranja.
          </span>
          <button
            type="button"
            onClick={onIgnoreIncomplete}
            className="shrink-0 rounded px-2 py-1 text-xs font-medium text-orange-700 hover:bg-orange-100 dark:text-orange-400 dark:hover:bg-orange-900/30"
          >
            Ignorar
          </button>
        </div>
      )}

      {/* ── Información del vehículo ── */}
      <Card className="p-6">
        <h2 className="mb-4 font-semibold">Información del vehículo</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Lote *">
            <input
              name="lot"
              required
              defaultValue={defaults.lot}
              className={inputCls('lot')}
              onChange={clearOn('lot')}
            />
            <InlineError message={err('lot')} />
          </Field>
          <Field label="Nombre *">
            <input
              name="name"
              required
              defaultValue={defaults.name}
              placeholder="Toyota RAV4 2025"
              className={inputCls('name')}
              onChange={clearOn('name')}
            />
            <InlineError message={err('name')} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Enlace">
              <input
                name="source_url"
                type="url"
                defaultValue={defaults.source_url}
                placeholder="https://www.copart.com/lot/…"
                className="input"
              />
            </Field>
          </div>
          {!isManual && identityFields}
        </div>
      </Card>

      {/* ── Subasta ── */}
      <VehicleAuctionCard
        defaults={defaults}
        fieldErrors={fieldErrors}
        onClearError={onClearError}
        warnedFields={warnedFields}
        onClearWarn={clearWarn}
        lotNumber={defaults.lot}
        yardTimeZone={defaults.yard_time_zone}
      />

      <AdvancedSection collapse={isManual}>
        {isManual && (
          <Card className="p-6">
            <h2 className="mb-4 font-semibold">Datos del vehículo</h2>
            <div className="grid gap-4 sm:grid-cols-2">{identityFields}</div>
          </Card>
        )}

        {/* ── Imágenes ── */}
        <Card className="p-6">
          <h2 className="mb-1 font-semibold">Imágenes</h2>
          <p className="mb-4 text-xs text-(--color-text-muted)">
            Arrastra para reordenar · ★ para cambiar la principal · máximo 5
            imágenes
          </p>
          <ImageGallery
            defaults={defaults}
            fieldErrors={fieldErrors}
            onClearError={onClearError}
            allImages={defaults.all_images}
          />
        </Card>

        {/* ── Detalles técnicos ── */}
        <Card className="p-6">
          <h2 className="mb-4 font-semibold">Detalles técnicos</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Transmisión (Transmission)">
              <select
                name="transmission"
                defaultValue={defaults.transmission}
                className={selectWarnCls('transmission')}
                onChange={clearOn('transmission')}
              >
                <option value="">—</option>
                <option value="automatic">Automática</option>
                <option value="manual">Manual</option>
                <option value="cvt">CVT</option>
                <option value="other">Otra</option>
              </select>
            </Field>
            <Field label="Kilometraje (Odometer)">
              <input
                name="mileage"
                type="number"
                min="0"
                step="1"
                defaultValue={defaults.mileage}
                className={inputCls('mileage')}
                onChange={clearOn('mileage')}
                placeholder="0"
              />
              <InlineError message={err('mileage')} />
            </Field>
            <Field label="Motor (Engine type)">
              <input
                name="engine_type"
                defaultValue={defaults.engine_type}
                placeholder="3.5L V-6 DOHC"
                className={inputCls('engine_type')}
                onChange={clearOn('engine_type')}
              />
            </Field>
            <Field label="Cilindros">
              <input
                name="cylinders"
                defaultValue={defaults.cylinders}
                placeholder="4, 6, ROTARY, ELECTRIC…"
                className="input"
              />
            </Field>
            <Field label="Tren motriz (Drivetrain)">
              <input
                name="drivetrain"
                defaultValue={defaults.drivetrain}
                placeholder="FWD, RWD, AWD, 4WD…"
                className="input"
              />
            </Field>
            <Field label="Combustible (Fuel type)">
              <input
                name="fuel_type"
                defaultValue={defaults.fuel_type}
                className={selectWarnCls('fuel_type')}
                placeholder="Gasoline, Electric, Hybrid…"
              />
            </Field>
            <Field label="¿Tiene llave?">
              <select
                name="has_key"
                defaultValue={defaults.has_key ?? ''}
                className={selectWarnCls('has_key')}
                onChange={clearOn('has_key')}
              >
                <option value="">—</option>
                <option value="true">Sí</option>
                <option value="false">No</option>
              </select>
            </Field>
            <Field label="Ubicación (Location)">
              <input
                name="location"
                defaultValue={defaults.location}
                placeholder="Patio / Aduana / EE.UU."
                className="input"
              />
            </Field>
          </div>
        </Card>

        {/* ── Daños ── */}
        <Card className="p-6">
          <h2 className="mb-4 font-semibold">Daños</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Daño primario">
              <input
                name="primary_damage"
                defaultValue={defaults.primary_damage}
                placeholder="Front End, Side…"
                className={inputCls('primary_damage')}
                onChange={clearOn('primary_damage')}
              />
            </Field>
            <Field label="Daño secundario">
              <input
                name="secondary_damage"
                defaultValue={defaults.secondary_damage}
                placeholder="Minor Dents/Scratches…"
                className="input"
              />
            </Field>
          </div>
        </Card>
      </AdvancedSection>
    </>
  )
}
