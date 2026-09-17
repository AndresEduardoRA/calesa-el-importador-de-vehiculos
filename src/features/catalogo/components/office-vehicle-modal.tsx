'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Loader2,
  Upload,
  X,
  Star,
  GripVertical,
  Plus,
  ImagePlus,
  Trash2,
} from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Switch } from '@/components/ui/switch'
import { useReorderableList } from '@/components/ui/use-reorderable-list'
import { cn } from '@/lib/utils'
import {
  fetchOfficeVehicleImageUrls,
  uploadNewOfficeImage,
} from '@/features/catalogo/queries/office-vehicle-images.client'
import {
  createOfficeVehicle,
  updateOfficeVehicle,
  syncOfficeImages,
} from '@/features/catalogo/actions/office-actions'
import {
  draftFromOfficeVehicle,
  draftToOfficePayload,
  type OfficeVehicleDraft,
} from '@/features/catalogo/lib/office-vehicle-draft'
import type { OfficeStatus } from '@/features/catalogo/types'
import type { OfficeVehicle } from '@/types/database'

/** Imagen del editor: existente (URL persistida) o nueva (File sin subir aún). */
type ImgItem =
  | { kind: 'existing'; url: string }
  | { kind: 'new'; file: File; preview: string }

const CONDITION_OPTIONS = [
  { value: '', label: '—' },
  { value: 'new', label: 'Nuevo' },
  { value: 'used', label: 'Usado' },
] as const

const STATUS_OPTIONS = [
  { value: 'available', label: 'Disponible' },
  { value: 'reserved', label: 'Reservado' },
  { value: 'sold', label: 'Vendido' },
  { value: 'withdrawn', label: 'Retirado' },
] as const

const TRANSMISSION_OPTIONS = [
  { value: '', label: '—' },
  { value: 'automatic', label: 'Automática' },
  { value: 'manual', label: 'Manual' },
  { value: 'cvt', label: 'CVT' },
  { value: 'other', label: 'Otra' },
] as const

const FUEL_OPTIONS = [
  { value: '', label: '—' },
  { value: 'gasoline', label: 'Gasolina' },
  { value: 'diesel', label: 'Diésel' },
  { value: 'hybrid', label: 'Híbrido' },
  { value: 'plugin_hybrid', label: 'Híbrido enchufable' },
  { value: 'electric', label: 'Eléctrico' },
  { value: 'other', label: 'Otro' },
] as const

/** Un arrastre de ficheros (vs. el reorden interno de las miniaturas). */
function isFileDrag(e: React.DragEvent) {
  return Array.from(e.dataTransfer.types).includes('Files')
}

/**
 * Agrupador plano de campos: kicker en mayúsculas + línea divisoria, sin
 * envolver en `Card` (evita tarjetas dentro de tarjetas en el layout de dos
 * columnas). Local a este modal a propósito, igual que en
 * `catalog-vehicle-modal.tsx` (China) y `scraped-vehicle-modal.tsx` (USA) —
 * mismo patrón, duplicado adrede.
 */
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
 * Editor de un vehículo del catálogo Oficina. Calcado de
 * `CatalogVehicleModal` (catálogo China), con su misma propiedad clave:
 *
 * **COMMIT DIFERIDO** — los ficheros elegidos viven en el estado del cliente
 * (`{kind:'new', file, preview}`) y solo se suben al bucket al pulsar Guardar.
 * Cerrar o cancelar el modal no deja NADA en Storage, sin necesidad de TTL ni
 * de un job de barrido.
 */
export function OfficeVehicleModal({
  open,
  onClose,
  vehicle,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  /** Ficha completa (con campos internos) al editar; `null` al crear. */
  vehicle: OfficeVehicle | null
  onSaved?: (id: string | null) => void
}) {
  const router = useRouter()
  // El padre monta este modal condicionalmente (`{editorOpen && <…>}`), así que
  // cada apertura es un montaje nuevo y el inicializador ya deja el draft
  // correcto. No hace falta resincronizarlo con un efecto.
  const [draft, setDraft] = useState<OfficeVehicleDraft>(() =>
    draftFromOfficeVehicle(vehicle),
  )
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof OfficeVehicleDraft>(
    k: K,
    val: OfficeVehicleDraft[K],
  ) => setDraft((d) => ({ ...d, [k]: val }))

  // ── Imágenes (commit diferido: se suben al bucket sólo al guardar) ──
  const [imgItems, setImgItems] = useState<ImgItem[]>([])
  const [imgLoading, setImgLoading] = useState(false)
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

  // Carga las imágenes existentes al abrir (edición); vacío al crear.
  useEffect(() => {
    if (!open) {
      return
    }
    let cancelled = false
    ;(async () => {
      if (!vehicle?.id) {
        setImgItems([])
        return
      }
      setImgLoading(true)
      const urls = await fetchOfficeVehicleImageUrls(vehicle.id)
      if (cancelled) {
        return
      }
      setImgItems(urls.map((url) => ({ kind: 'existing' as const, url })))
      setImgLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [open, vehicle?.id])

  function addFiles(files: File[]) {
    // Solo descarta lo que el navegador informa con certeza que no es
    // imagen: un HEIC sin MIME asociado (`file.type === ''`) pasa igual, y
    // `compressImage` da su mensaje específico recién al guardar.
    const images = files.filter((f) => !f.type || f.type.startsWith('image/'))
    if (!images.length) {
      return
    }
    setImgItems((prev) => [
      ...prev,
      ...images.map((file) => ({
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

  function addCustomField() {
    setDraft((d) => ({
      ...d,
      custom_fields: [...d.custom_fields, { key: '', value: '' }],
    }))
  }

  function setCustomField(i: number, patch: { key?: string; value?: string }) {
    setDraft((d) => ({
      ...d,
      custom_fields: d.custom_fields.map((f, idx) =>
        idx === i ? { ...f, ...patch } : f,
      ),
    }))
  }

  function removeCustomField(i: number) {
    setDraft((d) => ({
      ...d,
      custom_fields: d.custom_fields.filter((_, idx) => idx !== i),
    }))
  }

  async function save() {
    if (!draft.brand.trim()) {
      toast.error('La marca es obligatoria.')
      return
    }
    if (!draft.title.trim()) {
      toast.error('El título es obligatorio.')
      return
    }
    setSaving(true)
    const payload = draftToOfficePayload(draft, vehicle)
    const res = vehicle
      ? await updateOfficeVehicle(vehicle.id, payload)
      : await createOfficeVehicle(payload)
    if (res.error) {
      setSaving(false)
      toast.error(res.error)
      return
    }
    const newId = (res as { id?: string }).id ?? vehicle?.id ?? null

    // Commit de imágenes: subir las nuevas (comprimir + hash/dedupe) y
    // sincronizar orden/borrados.
    if (newId && (imgItems.length > 0 || vehicle)) {
      try {
        const orderedUrls: string[] = []
        for (const it of imgItems) {
          if (it.kind === 'existing') {
            orderedUrls.push(it.url)
          } else {
            orderedUrls.push(await uploadNewOfficeImage(it.file))
          }
        }
        const sync = await syncOfficeImages(newId, orderedUrls)
        if (sync.error) {
          toast.error(`Vehículo guardado; error en imágenes: ${sync.error}`)
        }
      } catch (e) {
        toast.error(
          `Vehículo guardado; error subiendo imágenes: ${e instanceof Error ? e.message : 'desconocido'}`,
        )
      }
    }
    imgItems.forEach((it) => {
      if (it.kind === 'new') {
        URL.revokeObjectURL(it.preview)
      }
    })

    setSaving(false)
    toast.success(vehicle ? 'Vehículo actualizado' : 'Vehículo creado')
    onSaved?.(newId)
    onClose()
    router.refresh()
  }

  const pendingCount = imgItems.filter((it) => it.kind === 'new').length

  const fileInput = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*"
      multiple
      className="hidden"
      onChange={(e) => {
        addFiles(Array.from(e.target.files ?? []))
        if (e.target) {
          e.target.value = ''
        }
      }}
    />
  )

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={vehicle ? 'Editar vehículo' : 'Nuevo vehículo en oficina'}
      subtitle={
        vehicle
          ? 'Actualiza los datos del vehículo.'
          : 'Completa los datos para agregarlo al catálogo.'
      }
      size="xl"
      maxWidth="max-w-[1060px]"
      noPadding
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-x-8 gap-y-6">
            {/* ── Columna izquierda: el vehículo ── */}
            <div className="flex min-w-0 flex-col gap-6">
              <Section title="Identificación">
                <Field label="Título / nombre comercial *">
                  <input
                    value={draft.title}
                    onChange={(e) => set('title', e.target.value)}
                    placeholder="Ej. Toyota RAV4 2022 4x4 full"
                    className="input text-sm"
                    autoFocus
                  />
                </Field>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Marca *">
                    <input
                      value={draft.brand}
                      onChange={(e) => set('brand', e.target.value)}
                      placeholder="Toyota"
                      className="input text-sm"
                    />
                  </Field>
                  <Field label="Modelo">
                    <input
                      value={draft.model}
                      onChange={(e) => set('model', e.target.value)}
                      placeholder="RAV4"
                      className="input text-sm"
                    />
                  </Field>
                  <Field label="Año">
                    <input
                      type="number"
                      value={draft.year}
                      onChange={(e) => set('year', e.target.value)}
                      className="input tabular text-sm"
                      placeholder="2022"
                    />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Color">
                    <input
                      value={draft.color}
                      onChange={(e) => set('color', e.target.value)}
                      className="input text-sm"
                    />
                  </Field>
                  <Field label="VIN / chasis">
                    <input
                      value={draft.vin}
                      onChange={(e) => set('vin', e.target.value)}
                      className="input text-sm"
                    />
                  </Field>
                  <Field label="Placa">
                    <input
                      value={draft.plate}
                      onChange={(e) => set('plate', e.target.value)}
                      className="input text-sm"
                    />
                  </Field>
                </div>

                <Field label="Condición">
                  <SegmentedControl
                    value={draft.condition}
                    onChange={(v) =>
                      set('condition', v as OfficeVehicleDraft['condition'])
                    }
                    options={[...CONDITION_OPTIONS]}
                    size="sm"
                    ariaLabel="Condición"
                  />
                </Field>

                <Field label="Descripción">
                  <textarea
                    value={draft.description}
                    onChange={(e) => set('description', e.target.value)}
                    rows={3}
                    className="input text-sm"
                    placeholder="Texto largo que se publica con el vehículo."
                  />
                </Field>
              </Section>

              <Section title="Ficha técnica">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Kilometraje (km)">
                    <input
                      type="number"
                      value={draft.mileage_km}
                      onChange={(e) => set('mileage_km', e.target.value)}
                      className="input tabular text-sm"
                    />
                  </Field>
                  <Field label="Transmisión">
                    <select
                      value={draft.transmission}
                      onChange={(e) =>
                        set(
                          'transmission',
                          e.target.value as OfficeVehicleDraft['transmission'],
                        )
                      }
                      className="select text-sm"
                    >
                      {TRANSMISSION_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Combustible">
                    <select
                      value={draft.fuel_type}
                      onChange={(e) =>
                        set(
                          'fuel_type',
                          e.target.value as OfficeVehicleDraft['fuel_type'],
                        )
                      }
                      className="select text-sm"
                    >
                      {FUEL_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Motor">
                    <input
                      value={draft.engine_type}
                      onChange={(e) => set('engine_type', e.target.value)}
                      className="input text-sm"
                      placeholder="2.5L 4 cil."
                    />
                  </Field>
                  <Field label="Tracción">
                    <input
                      value={draft.drivetrain}
                      onChange={(e) => set('drivetrain', e.target.value)}
                      className="input text-sm"
                      placeholder="AWD"
                    />
                  </Field>
                  <Field label="Carrocería">
                    <input
                      value={draft.body_style}
                      onChange={(e) => set('body_style', e.target.value)}
                      className="input text-sm"
                      placeholder="SUV"
                    />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Puertas">
                    <input
                      type="number"
                      value={draft.doors}
                      onChange={(e) => set('doors', e.target.value)}
                      className="input tabular text-sm"
                    />
                  </Field>
                  <Field label="Pasajeros">
                    <input
                      type="number"
                      value={draft.passengers}
                      onChange={(e) => set('passengers', e.target.value)}
                      className="input tabular text-sm"
                    />
                  </Field>
                </div>
              </Section>

              <Section
                title="Campos personalizados"
                action={
                  <button
                    type="button"
                    onClick={addCustomField}
                    className="btn btn-ghost btn-sm gap-1"
                  >
                    <Plus size={14} /> Añadir
                  </button>
                }
              >
                {draft.custom_fields.length === 0 ? (
                  <p className="text-xs text-(--color-ink-faint)">
                    Sin campos personalizados.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {draft.custom_fields.map((f, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <input
                          value={f.key}
                          onChange={(e) =>
                            setCustomField(i, { key: e.target.value })
                          }
                          placeholder="Etiqueta"
                          className="input text-sm"
                        />
                        <input
                          value={f.value}
                          onChange={(e) =>
                            setCustomField(i, { value: e.target.value })
                          }
                          placeholder="Valor"
                          className="input text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => removeCustomField(i)}
                          title="Quitar"
                          className="btn btn-ghost btn-sm shrink-0"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </Section>
            </div>

            {/* ── Columna derecha: comercial y publicación ── */}
            <div className="flex min-w-0 flex-col gap-6">
              <Section title="Precio y disponibilidad">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Precio USD">
                    <input
                      type="number"
                      value={draft.price_usd}
                      onChange={(e) => set('price_usd', e.target.value)}
                      className="input tabular text-sm"
                      placeholder="24500"
                    />
                  </Field>
                  <Field label="Precio Bs.">
                    <input
                      type="number"
                      value={draft.price_bob}
                      onChange={(e) => set('price_bob', e.target.value)}
                      className="input tabular text-sm"
                    />
                  </Field>
                </div>

                <Field
                  label="Precio mínimo USD (interno)"
                  hint="Piso de negociación. No se publica ni se muestra en la ficha."
                >
                  <input
                    type="number"
                    value={draft.min_price_usd}
                    onChange={(e) => set('min_price_usd', e.target.value)}
                    className="input tabular text-sm"
                  />
                </Field>

                <Field label="Estado de venta">
                  <SegmentedControl
                    value={draft.status}
                    onChange={(v) => set('status', v as OfficeStatus)}
                    options={[...STATUS_OPTIONS]}
                    size="sm"
                    ariaLabel="Estado de venta"
                  />
                </Field>

                {/* Siempre montado (celda reservada): a diferencia de antes,
                    ya no se desmonta al salir de `status === 'sold'` — eso
                    hacía saltar el alto de la columna al cambiar de estado.
                    `draftToOfficePayload` ya envía `sold_price_usd` sin
                    condicionarlo al estado, así que deshabilitarlo acá no
                    cambia qué se guarda. */}
                <Field
                  label="Precio de venta USD"
                  hint="La fecha de venta se registra sola al marcar como vendido."
                >
                  <input
                    type="number"
                    value={draft.sold_price_usd}
                    onChange={(e) => set('sold_price_usd', e.target.value)}
                    disabled={draft.status !== 'sold'}
                    className={cn(
                      'input tabular text-sm',
                      draft.status !== 'sold' &&
                        'opacity-50 disabled:cursor-not-allowed',
                    )}
                  />
                </Field>

                <Field label="Ubicación">
                  <input
                    value={draft.location}
                    onChange={(e) => set('location', e.target.value)}
                    placeholder="Ej. Santa Cruz"
                    className="input text-sm"
                  />
                </Field>

                <div className="space-y-3 border-t border-(--color-line) pt-4">
                  <div>
                    <Switch
                      checked={draft.is_negotiable}
                      onChange={(v) => set('is_negotiable', v)}
                      label="Precio negociable"
                    />
                  </div>
                  <div>
                    <Switch
                      checked={draft.accepts_trade_in}
                      onChange={(v) => set('accepts_trade_in', v)}
                      label="Acepta permuta"
                    />
                  </div>
                  <div>
                    <Switch
                      checked={draft.has_plates}
                      onChange={(v) => set('has_plates', v)}
                      label="Placado / nacionalizado"
                    />
                  </div>
                </div>
              </Section>

              <Section title="Publicación">
                <Switch
                  checked={draft.is_active}
                  onChange={(v) => set('is_active', v)}
                  label="Publicado en el catálogo"
                  hint="Desactívalo para ocultarlo sin borrarlo."
                />
                <Field label="Orden en el listado">
                  <input
                    type="number"
                    value={draft.sort_order}
                    onChange={(e) => set('sort_order', e.target.value)}
                    className="input tabular text-sm"
                  />
                </Field>
              </Section>
            </div>
          </div>

          <div className="mt-6">
            <Section
              title="Imágenes"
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
              {fileInput}
              <p className="-mt-2 text-xs text-(--color-ink-faint)">
                Arrastra para reordenar · la primera es la principal · se
                comprimen y suben al guardar
              </p>

              {imgLoading ? (
                <p className="py-4 text-center text-sm text-(--color-ink-faint)">
                  <Loader2 size={14} className="mr-1 inline animate-spin" />
                  Cargando imágenes…
                </p>
              ) : (
                <>
                  {imgItems.length > 0 && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {imgItems.map((it, i) => {
                        const src = it.kind === 'existing' ? it.url : it.preview
                        return (
                          <div
                            key={i}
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
                            {it.kind === 'new' && !saving && (
                              <span className="absolute top-1 right-1 rounded bg-black/60 px-1 py-0.5 text-[0.55rem] font-semibold text-white transition-opacity group-hover:opacity-0">
                                Nueva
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
                                className="absolute bottom-1 left-1 rounded-full bg-black/60 p-0.5 text-white opacity-0 transition-opacity hover:bg-(--color-copper) group-hover:opacity-100"
                              >
                                <Star size={10} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => removeImg(i)}
                              title="Eliminar"
                              className="absolute right-1 bottom-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity hover:bg-red-600 group-hover:opacity-100"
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
                      if (!isFileDrag(e)) {
                        return
                      }
                      setDropActive(false)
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
                    {imgItems.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="flex w-full flex-col items-center justify-center gap-2 py-6 text-(--color-ink-faint) transition-colors hover:text-(--color-copper)"
                      >
                        <ImagePlus size={22} />
                        <span className="text-sm font-medium">
                          Arrastra imágenes aquí o haz clic para elegirlas
                        </span>
                        <span className="text-xs">
                          JPG o PNG · se comprimen y suben al guardar
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="flex w-full items-center justify-center gap-2 py-2 text-xs text-(--color-ink-faint) transition-colors hover:text-(--color-copper)"
                      >
                        <ImagePlus size={14} />
                        Arrastra imágenes aquí o haz clic para agregar
                      </button>
                    )}
                  </div>
                </>
              )}
            </Section>
          </div>

          <div className="mt-6">
            <Section title="Nota interna">
              <Field
                label="Nota"
                hint="Nunca se publica ni sale en las lecturas del catálogo."
              >
                <textarea
                  value={draft.note}
                  onChange={(e) => set('note', e.target.value)}
                  rows={2}
                  className="input text-sm"
                />
              </Field>
            </Section>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-(--color-line) p-4">
          {imgItems.length > 0 ? (
            <span className="text-xs text-(--color-ink-faint)">
              {imgItems.length} {imgItems.length === 1 ? 'imagen' : 'imágenes'}
              {pendingCount > 0 && ` · ${pendingCount} sin subir`}
            </span>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}{' '}
              {vehicle ? 'Guardar cambios' : 'Crear vehículo'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
