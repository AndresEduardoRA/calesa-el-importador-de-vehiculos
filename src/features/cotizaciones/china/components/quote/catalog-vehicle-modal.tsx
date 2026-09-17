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
  Settings,
} from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Switch } from '@/components/ui/switch'
import { useReorderableList } from '@/components/ui/use-reorderable-list'
import { cn } from '@/lib/utils'
import {
  fetchCatalogVehicleImageUrls,
  uploadNewCatalogImage,
} from '@/features/cotizaciones/china/queries/catalog-vehicle-images.client'
import {
  createVehicle,
  updateVehicle,
  syncCatalogImages,
} from '@/features/cotizaciones/catalog-actions'
import {
  draftFromVehicle,
  draftToPayload,
  type VehicleDraft,
} from '@/features/cotizaciones/china/lib/catalog-vehicle-draft'
import {
  CATALOG_CONDITIONS,
  CATALOG_CONDITION_LABEL,
  CATALOG_FUEL_TYPES,
  CATALOG_FUEL_TYPE_LABEL,
  CATALOG_DRIVETRAINS,
  CATALOG_DRIVETRAIN_LABEL,
  CATALOG_TRANSMISSIONS,
  CATALOG_TRANSMISSION_LABEL,
  CATALOG_BODY_STYLES,
  CATALOG_BODY_STYLE_LABEL,
} from '@/features/cotizaciones/china/lib/catalog-vehicle-options'
import type { CatalogCategory, CatalogVehicle } from '@/types/database'
import { CatalogCategoryModal } from './catalog-category-modal'

/** Imagen del editor: existente (URL persistida) o nueva (File sin subir aún). */
type ImgItem =
  | { kind: 'existing'; url: string }
  | { kind: 'new'; file: File; preview: string }

const CONDITION_OPTIONS = [
  { value: '', label: '—' },
  ...CATALOG_CONDITIONS.map((v) => ({
    value: v,
    label: CATALOG_CONDITION_LABEL[v],
  })),
] as const

const FUEL_OPTIONS = [
  { value: '', label: '—' },
  ...CATALOG_FUEL_TYPES.map((v) => ({
    value: v,
    label: CATALOG_FUEL_TYPE_LABEL[v],
  })),
] as const

const DRIVETRAIN_OPTIONS = [
  { value: '', label: '—' },
  ...CATALOG_DRIVETRAINS.map((v) => ({
    value: v,
    label: CATALOG_DRIVETRAIN_LABEL[v],
  })),
] as const

const BODY_STYLE_OPTIONS = [
  { value: '', label: '—' },
  ...CATALOG_BODY_STYLES.map((v) => ({
    value: v,
    label: CATALOG_BODY_STYLE_LABEL[v],
  })),
] as const

const TRANSMISSION_OPTIONS = [
  { value: '', label: '—' },
  ...CATALOG_TRANSMISSIONS.map((v) => ({
    value: v,
    label: CATALOG_TRANSMISSION_LABEL[v],
  })),
] as const

/** Un arrastre de ficheros (vs. el reorden interno de las miniaturas). */
function isFileDrag(e: React.DragEvent) {
  return Array.from(e.dataTransfer.types).includes('Files')
}

/**
 * Agrupador plano de campos: título pequeño en mayúsculas + línea divisoria,
 * sin envolver en `Card` (evita tarjetas dentro de tarjetas en el layout de
 * dos columnas). Local a este modal a propósito — no se replica todavía en
 * otros formularios de cotizaciones.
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

/** Input con prefijo/sufijo fijo dentro de la caja (ej. "$", "cc"). */
function AffixInput({
  prefix,
  suffix,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  prefix?: string
  suffix?: string
}) {
  return (
    <div className="relative">
      {prefix && (
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-(--color-ink-faint)">
          {prefix}
        </span>
      )}
      <input
        {...props}
        className={cn(
          'input text-sm',
          prefix && 'pl-6',
          suffix && 'pr-8',
          className,
        )}
      />
      {suffix && (
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-(--color-ink-faint)">
          {suffix}
        </span>
      )}
    </div>
  )
}

export function CatalogVehicleModal({
  open,
  onClose,
  categories,
  defaultCategoryId,
  vehicle,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  categories: CatalogCategory[]
  defaultCategoryId?: string | undefined
  vehicle: CatalogVehicle | null
  /** Llamado tras guardar (created/updated) con el id del vehículo. */
  onSaved?: (id: string | null) => void
}) {
  const router = useRouter()
  const [draft, setDraft] = useState<VehicleDraft>(() =>
    draftFromVehicle(vehicle, defaultCategoryId ?? categories[0]?.id ?? ''),
  )
  const [saving, setSaving] = useState(false)
  const [categoryModalOpen, setCategoryModalOpen] = useState(false)

  const set = <K extends keyof VehicleDraft>(k: K, val: VehicleDraft[K]) =>
    setDraft((d) => ({ ...d, [k]: val }))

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
      const urls = await fetchCatalogVehicleImageUrls(vehicle.id)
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

  async function save() {
    if (!draft.category_id) {
      toast.error('Elige una categoría.')
      return
    }
    if (!draft.description.trim()) {
      toast.error('La descripción (nombre) es obligatoria.')
      return
    }
    if (draft.condition === 'used' && !draft.mileage_km.trim()) {
      toast.error('El kilometraje es obligatorio para vehículos usados.')
      return
    }
    setSaving(true)
    const payload = draftToPayload(draft)
    const res = vehicle
      ? await updateVehicle(vehicle.id, payload)
      : await createVehicle(payload)
    if (res.error) {
      setSaving(false)
      toast.error(res.error)
      return
    }
    const newId = (res as { id?: string }).id ?? vehicle?.id ?? null

    // Commit de imágenes: subir las nuevas (hash/dedupe) y sincronizar orden/borrados.
    if (newId && (imgItems.length > 0 || vehicle)) {
      try {
        const orderedUrls: string[] = []
        for (const it of imgItems) {
          if (it.kind === 'existing') {
            orderedUrls.push(it.url)
          } else {
            orderedUrls.push(await uploadNewCatalogImage(it.file))
          }
        }
        const sync = await syncCatalogImages(newId, orderedUrls)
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
      title={vehicle ? 'Editar vehículo' : 'Nuevo vehículo'}
      subtitle={
        vehicle
          ? 'Actualiza los datos del vehículo en el catálogo.'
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
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-5">
                  <div className="sm:col-span-3">
                    <Field label="Categoría *">
                      <div className="flex items-center gap-2">
                        <select
                          value={draft.category_id}
                          onChange={(e) => set('category_id', e.target.value)}
                          className="select text-sm"
                        >
                          <option value="">—</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                              {c.is_active ? '' : ' (inactiva)'}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setCategoryModalOpen(true)}
                          title="Gestionar categorías"
                          className="btn btn-ghost btn-sm shrink-0"
                        >
                          <Settings size={14} />
                        </button>
                      </div>
                    </Field>
                  </div>
                  <div className="sm:col-span-2">
                    <Field label="Condición">
                      <SegmentedControl
                        value={draft.condition}
                        onChange={(v) => {
                          const condition = v as VehicleDraft['condition']
                          setDraft((d) => ({
                            ...d,
                            condition,
                            mileage_km:
                              condition === 'used' ? d.mileage_km : '',
                          }))
                        }}
                        options={CONDITION_OPTIONS}
                        size="sm"
                        ariaLabel="Condición"
                      />
                    </Field>
                  </div>
                </div>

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
                      placeholder="2025"
                    />
                  </Field>
                </div>

                <Field
                  label="Descripción / nombre *"
                  hint="Así se ve en el catálogo."
                >
                  <input
                    value={draft.description}
                    onChange={(e) => set('description', e.target.value)}
                    placeholder="Ej. BYD Song Plus DM-i 2025 Champion Edition"
                    className="input text-sm"
                    autoFocus
                  />
                </Field>
              </Section>

              <Section title="Ficha técnica">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Combustible">
                    <select
                      value={draft.fuel_type}
                      onChange={(e) => {
                        const fuel_type = e.target
                          .value as VehicleDraft['fuel_type']
                        setDraft((d) => ({
                          ...d,
                          fuel_type,
                          displacement_cc:
                            fuel_type === 'electric' ? '' : d.displacement_cc,
                        }))
                      }}
                      className="select text-sm"
                    >
                      {FUEL_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Carrocería">
                    <select
                      value={draft.body_style}
                      onChange={(e) =>
                        set(
                          'body_style',
                          e.target.value as VehicleDraft['body_style'],
                        )
                      }
                      className="select text-sm"
                    >
                      {BODY_STYLE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </Field>

                  {draft.fuel_type !== 'electric' && (
                    <Field label="Cilindrada">
                      <AffixInput
                        suffix="cc"
                        type="number"
                        value={draft.displacement_cc}
                        onChange={(e) => set('displacement_cc', e.target.value)}
                        className="tabular"
                      />
                    </Field>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Tracción">
                    <select
                      value={draft.drivetrain}
                      onChange={(e) =>
                        set(
                          'drivetrain',
                          e.target.value as VehicleDraft['drivetrain'],
                        )
                      }
                      className="select text-sm"
                    >
                      {DRIVETRAIN_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Transmisión">
                    <select
                      value={draft.transmission}
                      onChange={(e) =>
                        set(
                          'transmission',
                          e.target.value as VehicleDraft['transmission'],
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

                  {/* Siempre montado (celda reservada): `condition` ya limpia
                      `mileage_km` al salir de 'used' (ver el onChange del
                      SegmentedControl más arriba), así que deshabilitado acá
                      coincide con lo que se envía — draftToPayload también
                      lo descarta salvo `condition === 'used'`. */}
                  <Field label="Kilometraje (km) *">
                    <input
                      type="number"
                      value={draft.mileage_km}
                      onChange={(e) => set('mileage_km', e.target.value)}
                      disabled={draft.condition !== 'used'}
                      className={cn(
                        'input tabular text-sm',
                        draft.condition !== 'used' &&
                          'opacity-50 disabled:cursor-not-allowed',
                      )}
                    />
                  </Field>
                </div>
              </Section>

              <Section
                title="Campos adicionales"
                action={
                  <button
                    type="button"
                    onClick={() =>
                      set('custom_fields', [
                        ...draft.custom_fields,
                        { key: '', value: '' },
                      ])
                    }
                    className="btn btn-ghost btn-sm gap-1"
                  >
                    <Plus size={14} /> Agregar
                  </button>
                }
              >
                {draft.custom_fields.length === 0 ? (
                  <p className="text-sm italic text-(--color-ink-faint)">
                    Sin campos adicionales.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {draft.custom_fields.map((f, i) => (
                      <div key={i} className="flex gap-1.5">
                        <input
                          value={f.key}
                          onChange={(e) => {
                            const next = [...draft.custom_fields]
                            next[i] = { ...next[i]!, key: e.target.value }
                            set('custom_fields', next)
                          }}
                          placeholder="Clave"
                          className="input w-32 text-sm"
                        />
                        <input
                          value={f.value}
                          onChange={(e) => {
                            const next = [...draft.custom_fields]
                            next[i] = { ...next[i]!, value: e.target.value }
                            set('custom_fields', next)
                          }}
                          placeholder="Valor"
                          className="input flex-1 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            set(
                              'custom_fields',
                              draft.custom_fields.filter((_, idx) => idx !== i),
                            )
                          }
                          title="Quitar campo"
                          className="btn btn-ghost btn-sm shrink-0 px-2 text-(--color-rust)"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </Section>
            </div>

            {/* ── Columna derecha: comercial y logística ── */}
            <div className="flex min-w-0 flex-col gap-6">
              <Section title="Precios y carga">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Compra China">
                    <AffixInput
                      prefix="$"
                      type="number"
                      step="0.01"
                      value={draft.purchase_price_china}
                      onChange={(e) =>
                        set('purchase_price_china', e.target.value)
                      }
                      className="tabular"
                    />
                  </Field>
                  <Field label="FOB">
                    <AffixInput
                      prefix="$"
                      type="number"
                      step="0.01"
                      value={draft.fob_usd}
                      onChange={(e) => set('fob_usd', e.target.value)}
                      className="tabular"
                    />
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Dimensiones">
                    <input
                      value={draft.dimensions}
                      onChange={(e) => set('dimensions', e.target.value)}
                      className="input text-sm"
                    />
                  </Field>
                  <Field label="Cant. / 40HQ">
                    <input
                      type="number"
                      value={draft.qty_per_40hq}
                      onChange={(e) => set('qty_per_40hq', e.target.value)}
                      className="input tabular text-sm"
                    />
                  </Field>
                </div>
              </Section>

              <Section
                title="Imágenes"
                action={
                  <div className="flex items-center gap-2">
                    {imgItems.length > 0 && (
                      <span className="text-xs text-(--color-ink-faint)">
                        {imgItems.length}{' '}
                        {imgItems.length === 1 ? 'imagen' : 'imágenes'}
                        {pendingCount > 0 && ` · ${pendingCount} sin subir`}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="btn btn-ghost btn-sm gap-1"
                    >
                      <Upload size={14} /> Subir
                    </button>
                  </div>
                }
              >
                {fileInput}
                <p className="-mt-2 text-xs text-(--color-ink-faint)">
                  Arrastra para reordenar · la primera es la principal · se
                  suben al guardar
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
                          const src =
                            it.kind === 'existing' ? it.url : it.preview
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
                            PNG o JPG · se suben al guardar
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

              <Section title="Nota interna">
                <Field label="Nota" hint="Solo visible para el equipo.">
                  <textarea
                    value={draft.note}
                    onChange={(e) => set('note', e.target.value)}
                    rows={4}
                    className="input text-sm"
                  />
                </Field>
              </Section>
            </div>
          </div>
        </div>

        {/* `sort_order` sigue en el draft y se envía igual; solo se oculta. */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-(--color-line) p-4">
          <Switch
            checked={draft.is_active}
            onChange={(v) => set('is_active', v)}
            label="Activo"
            hint="Los inactivos no aparecen al elegir del catálogo."
            size="sm"
          />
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

      <CatalogCategoryModal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        categories={categories}
      />
    </Modal>
  )
}
