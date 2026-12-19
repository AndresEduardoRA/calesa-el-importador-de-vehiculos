'use client'

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { GripVertical, ImagePlus, Loader2, Star, Upload, X } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { useReorderableList } from '@/components/ui/use-reorderable-list'
import { cn } from '@/lib/utils'
import { VehicleTypePills } from '@/features/cotizaciones/components/vehicle-type-pills'
import {
  createDealerVehicle,
  discardDealerUploads,
  updateDealerVehicle,
} from '@/features/catalogo/actions/dealer-vehicles'
import { uploadNewDealerImage } from '@/features/catalogo/queries/dealer-vehicle-images.client'
import {
  dealerDraftFromVehicle,
  dealerDraftToPayload,
  invalidDealerPayload,
  type DealerVehicleDraft,
} from '@/features/catalogo/lib/dealer-vehicle-draft'
import { DEALER_VEHICLE_MAX_IMAGES } from '@/features/catalogo/lib/dealer-vehicle-limits'
import type { DealerVehicleDetail } from '@/features/catalogo/types'

/** Foto del editor: existente (URL persistida) o nueva (File sin subir aún). */
type ImgItem =
  | { kind: 'existing'; url: string }
  | { kind: 'new'; file: File; preview: string }

/** Un arrastre de ficheros (vs. el reorden interno de las miniaturas). */
function isFileDrag(e: React.DragEvent) {
  return Array.from(e.dataTransfer.types).includes('Files')
}

function Section({
  title,
  action,
  children,
}: {
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-b border-(--color-line) pb-2">
        <h3 className="kicker">{title}</h3>
        {action}
      </div>
      <div className="mt-4 space-y-4">{children}</div>
    </div>
  )
}

/**
 * Alta y edición de una ficha dealer, con las cuatro capas contra archivos
 * huérfanos (`.claude/rules/imagenes.md`):
 *
 * 1. **Commit diferido**: los `File` viven en el estado y se suben al guardar.
 *    Cancelar no deja nada en el bucket.
 * 2. **Rollback**: las fotos se suben **antes** de tocar la ficha. Si una falla,
 *    las que ya subieron se descartan (con refcount) y no se guarda NADA; si la
 *    ficha no se asienta, igual. La ficha nunca queda con una foto rota.
 * 3. y 4. (refcount al quitar, cascada al borrar) viven en las actions.
 *
 * El padre lo monta condicionalmente (`{open && <…>}`): cada apertura es un
 * montaje nuevo y el inicializador ya deja el draft correcto.
 */
export function DealerVehicleModal({
  onClose,
  onSaved,
  detail,
}: {
  onClose: () => void
  onSaved: (id: string) => void
  /** La ficha con sus fotos al editar; `null` al crear. */
  detail: DealerVehicleDetail | null
}) {
  const vehicle = detail?.vehicle ?? null
  const [draft, setDraft] = useState<DealerVehicleDraft>(() =>
    dealerDraftFromVehicle(vehicle),
  )
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof DealerVehicleDraft>(
    k: K,
    val: DealerVehicleDraft[K],
  ) => setDraft((d) => ({ ...d, [k]: val }))

  // ── Fotos (commit diferido) ──
  const [imgItems, setImgItems] = useState<ImgItem[]>(() =>
    (detail?.images ?? []).map((i) => ({ kind: 'existing', url: i.url })),
  )
  const [dropActive, setDropActive] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const {
    dragIndex,
    overIndex,
    onDragStart,
    onDragOver,
    onDrop,
    onDragEnd,
    moveToFront,
  } = useReorderableList(setImgItems)

  function addFiles(files: File[]) {
    // Sólo descarta lo que el navegador informa con certeza que no es imagen: un
    // HEIC sin MIME (`type === ''`) pasa y `compressImage` da su mensaje al guardar.
    const images = files.filter((f) => !f.type || f.type.startsWith('image/'))
    if (!images.length) {
      return
    }
    const room = DEALER_VEHICLE_MAX_IMAGES - imgItems.length
    if (images.length > room) {
      toast.error(
        `Una ficha admite hasta ${DEALER_VEHICLE_MAX_IMAGES} fotos${room > 0 ? `: se agregaron ${room}` : ''}.`,
      )
    }
    setImgItems((prev) => [
      ...prev,
      ...images.slice(0, Math.max(0, room)).map((file) => ({
        kind: 'new' as const,
        file,
        preview: URL.createObjectURL(file),
      })),
    ])
  }

  function removeImg(i: number) {
    setImgItems((prev) => {
      const it = prev[i]
      if (it?.kind === 'new') {
        URL.revokeObjectURL(it.preview)
      }
      return prev.filter((_, idx) => idx !== i)
    })
  }

  async function save() {
    const payload = dealerDraftToPayload(draft)
    const invalid = invalidDealerPayload(payload)
    if (invalid) {
      toastError(invalid)
      return
    }
    setSaving(true)

    // Capa 2: lo que ESTE guardado subió, para descartarlo si algo falla.
    const uploaded: string[] = []
    async function discardUploads() {
      if (uploaded.length > 0) {
        try {
          await discardDealerUploads(uploaded)
        } catch {
          // El barrido de huérfanos recoge lo que quede; no es motivo de otro error.
        }
      }
    }

    const orderedUrls: string[] = []
    let photo = 0
    try {
      for (const it of imgItems) {
        photo += 1
        if (it.kind === 'existing') {
          orderedUrls.push(it.url)
        } else {
          const url = await uploadNewDealerImage(it.file)
          uploaded.push(url)
          orderedUrls.push(url)
        }
      }
    } catch (e) {
      await discardUploads()
      setSaving(false)
      toastError(
        `No se pudo subir la foto ${photo}: ${e instanceof Error ? e.message : 'error desconocido'}. No se guardó nada.`,
      )
      return
    }

    let res: Awaited<ReturnType<typeof createDealerVehicle>>
    try {
      res = vehicle
        ? await updateDealerVehicle(vehicle.id, payload, orderedUrls)
        : await createDealerVehicle(payload, orderedUrls)
    } catch {
      await discardUploads()
      setSaving(false)
      toastError('No se pudo guardar. Revisá tu conexión e intentá de nuevo.')
      return
    }
    if ('error' in res) {
      await discardUploads()
      setSaving(false)
      toastError(res.error)
      return
    }

    imgItems.forEach((it) => {
      if (it.kind === 'new') {
        URL.revokeObjectURL(it.preview)
      }
    })
    toast.success(vehicle ? 'Ficha actualizada' : 'Ficha creada')
    onSaved(('id' in res && res.id) || vehicle?.id || '')
    onClose()
  }

  const pendingCount = imgItems.filter((it) => it.kind === 'new').length

  return (
    <Modal
      open
      onClose={saving ? () => {} : onClose}
      title={vehicle ? 'Editar ficha dealer' : 'Nueva ficha dealer'}
      subtitle={
        vehicle
          ? 'Actualiza los datos de la ficha.'
          : 'Un auto de un dealer de EEUU, para cotizarlo.'
      }
      size="xl"
      maxWidth="max-w-[1060px]"
      noPadding
    >
      <div
        data-testid="dealer-vehicle-modal"
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-x-8 gap-y-6">
            <div className="flex min-w-0 flex-col gap-6">
              <Section title="Identificación">
                <Field label="Título *">
                  <input
                    value={draft.title}
                    onChange={(e) => set('title', e.target.value)}
                    placeholder="Ej. Toyota RAV4 Hybrid 2024 · dealer de Miami"
                    className="input text-sm"
                    autoFocus
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Marca">
                    <input
                      value={draft.brand}
                      onChange={(e) => set('brand', e.target.value)}
                      className="input text-sm"
                    />
                  </Field>
                  <Field label="Modelo">
                    <input
                      value={draft.model}
                      onChange={(e) => set('model', e.target.value)}
                      className="input text-sm"
                    />
                  </Field>
                  <Field label="Año">
                    <input
                      type="number"
                      value={draft.year}
                      onChange={(e) => set('year', e.target.value)}
                      className="input tabular text-sm"
                    />
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Versión">
                    <input
                      value={draft.trim}
                      onChange={(e) => set('trim', e.target.value)}
                      className="input text-sm"
                    />
                  </Field>
                  <Field label="Color">
                    <input
                      value={draft.color}
                      onChange={(e) => set('color', e.target.value)}
                      className="input text-sm"
                    />
                  </Field>
                  <Field label="Millas">
                    <input
                      type="number"
                      value={draft.mileage_mi}
                      onChange={(e) => set('mileage_mi', e.target.value)}
                      className="input tabular text-sm"
                    />
                  </Field>
                </div>
                <Field label="VIN">
                  <input
                    value={draft.vin}
                    onChange={(e) => set('vin', e.target.value)}
                    className="input text-sm"
                  />
                </Field>
                <Field
                  label="Tipo de vehículo"
                  hint="El cotizador arranca con las reglas de este tipo."
                >
                  <VehicleTypePills
                    value={draft.vehicle_type}
                    onChange={(t) => set('vehicle_type', t)}
                  />
                </Field>
              </Section>
            </div>

            <div className="flex min-w-0 flex-col gap-6">
              <Section title="Precio sugerido">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Precio nuevo (USD)">
                    <input
                      type="number"
                      value={draft.dealer_price_new_usd}
                      onChange={(e) =>
                        set('dealer_price_new_usd', e.target.value)
                      }
                      className="input tabular text-sm"
                      placeholder="31500"
                    />
                  </Field>
                  <Field label="Precio usado (USD)">
                    <input
                      type="number"
                      value={draft.dealer_price_used_usd}
                      onChange={(e) =>
                        set('dealer_price_used_usd', e.target.value)
                      }
                      className="input tabular text-sm"
                      placeholder="24000"
                    />
                  </Field>
                  <Field
                    label="Visto el"
                    hint="Una fecha para los dos precios: se pone sola al cambiar cualquiera; podés corregirla."
                  >
                    <input
                      type="date"
                      value={draft.dealer_price_at}
                      onChange={(e) => set('dealer_price_at', e.target.value)}
                      className="input tabular text-sm"
                    />
                  </Field>
                </div>
              </Section>

              <Section title="Dealer">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nombre">
                    <input
                      value={draft.dealer_name}
                      onChange={(e) => set('dealer_name', e.target.value)}
                      className="input text-sm"
                    />
                  </Field>
                  <Field label="Ubicación">
                    <input
                      value={draft.dealer_location}
                      onChange={(e) => set('dealer_location', e.target.value)}
                      className="input text-sm"
                    />
                  </Field>
                </div>
                <Field label="Enlace del anuncio">
                  <input
                    type="url"
                    value={draft.listing_url}
                    onChange={(e) => set('listing_url', e.target.value)}
                    placeholder="https://"
                    className="input text-sm"
                  />
                </Field>
                <Field
                  label="Nota"
                  hint="Interna: no sale en Compartir ni en ninguna cotización."
                >
                  <textarea
                    value={draft.note}
                    onChange={(e) => set('note', e.target.value)}
                    rows={3}
                    className="input text-sm"
                  />
                </Field>
              </Section>
            </div>
          </div>

          <div className="mt-6">
            <Section
              title="Fotos"
              action={
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="btn btn-ghost btn-sm gap-1"
                >
                  <Upload size={14} /> Subir
                </button>
              }
            >
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                data-testid="dealer-photo-input"
                className="hidden"
                onChange={(e) => {
                  addFiles(Array.from(e.target.files ?? []))
                  e.target.value = ''
                }}
              />
              <p className="-mt-2 text-xs text-(--color-ink-faint)">
                Arrastrá para reordenar · la primera es la principal · hasta{' '}
                {DEALER_VEHICLE_MAX_IMAGES} · se comprimen y suben al guardar
              </p>

              {imgItems.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {imgItems.map((it, i) => {
                    const src = it.kind === 'existing' ? it.url : it.preview
                    return (
                      <div
                        key={src}
                        data-testid="dealer-photo-thumb"
                        draggable
                        onDragStart={() => onDragStart(i)}
                        onDragOver={(e) => onDragOver(e, i)}
                        onDrop={(e) => onDrop(e, i)}
                        onDragEnd={onDragEnd}
                        className={cn(
                          'group relative h-20 w-20 shrink-0 cursor-grab overflow-hidden rounded-lg border-2 transition-all active:cursor-grabbing',
                          overIndex === i && dragIndex !== i
                            ? 'border-(--color-copper) ring-1 ring-(--color-copper)'
                            : i === 0
                              ? 'border-(--color-copper)'
                              : 'border-(--color-line)',
                          dragIndex === i && 'opacity-40',
                        )}
                      >
                        <span className="pointer-events-none absolute top-1 left-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-black/55 text-[11px] font-bold text-white">
                          {i + 1}
                        </span>
                        <span className="absolute top-1 left-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100">
                          <GripVertical size={12} />
                        </span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={src}
                          alt={`Foto ${i + 1}`}
                          draggable={false}
                          className="h-full w-full object-cover"
                        />
                        {saving && it.kind === 'new' && (
                          <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white">
                            <Loader2 size={16} className="animate-spin" />
                          </span>
                        )}
                        {i === 0 ? (
                          <span className="absolute bottom-1 left-1 flex items-center gap-0.5 rounded bg-(--color-copper)/90 px-1 py-0.5 text-[0.55rem] font-semibold text-white">
                            <Star size={8} fill="currentColor" />
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => moveToFront(i)}
                            title="Hacer principal"
                            className="absolute bottom-1 left-1 rounded-full bg-black/60 p-0.5 text-white opacity-0 transition-opacity hover:bg-(--color-copper) group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                          >
                            <Star size={10} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeImg(i)}
                          title="Quitar"
                          aria-label={`Quitar la foto ${i + 1}`}
                          className="absolute right-1 bottom-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity hover:bg-red-600 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}

              <div
                onDragOver={(e) => {
                  if (!isFileDrag(e)) {
                    return
                  }
                  e.preventDefault()
                  setDropActive(true)
                }}
                onDragLeave={(e) => {
                  if (isFileDrag(e)) {
                    setDropActive(false)
                  }
                }}
                onDrop={(e) => {
                  if (!isFileDrag(e)) {
                    return
                  }
                  e.preventDefault()
                  setDropActive(false)
                  addFiles(Array.from(e.dataTransfer.files))
                }}
                className={cn(
                  'rounded-lg border-2 border-dashed transition-colors',
                  dropActive
                    ? 'border-(--color-copper) bg-(--color-copper)/5'
                    : 'border-(--color-line)',
                )}
              >
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={imgItems.length >= DEALER_VEHICLE_MAX_IMAGES}
                  className="flex w-full flex-col items-center justify-center gap-1 py-5 text-(--color-ink-faint) transition-colors hover:text-(--color-copper) disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <ImagePlus size={20} />
                  <span className="text-sm font-medium">
                    Arrastrá fotos acá o hacé clic para elegirlas
                  </span>
                </button>
              </div>
            </Section>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-(--color-line) p-4">
          {imgItems.length > 0 ? (
            <span className="text-xs text-(--color-ink-faint)">
              {imgItems.length} {imgItems.length === 1 ? 'foto' : 'fotos'}
              {pendingCount > 0 && ` · ${pendingCount} sin subir`}
            </span>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}{' '}
              {vehicle ? 'Guardar cambios' : 'Crear ficha'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
