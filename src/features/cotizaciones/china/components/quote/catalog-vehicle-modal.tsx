'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Upload, X, Star, GripVertical } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { uploadCatalogImageByHash } from '@/features/cotizaciones/lib/catalog-images'
import {
  createVehicle,
  updateVehicle,
  syncCatalogImages,
} from '@/features/cotizaciones/catalog-actions'
import type {
  CatalogCategory,
  CatalogVehicle,
  CatalogFuelType,
} from '@/types/database'

/** Imagen del editor: existente (URL persistida) o nueva (File sin subir aún). */
type ImgItem =
  | { kind: 'existing'; url: string }
  | { kind: 'new'; file: File; preview: string }

type CustomField = { key: string; value: string }

type VehicleDraft = {
  category_id: string
  description: string
  model: string
  fob_usd: string
  purchase_price_china: string
  dimensions: string
  qty_per_40hq: string
  condition: '' | 'new' | 'used'
  year: string
  fuel_type: '' | CatalogFuelType
  custom_fields: CustomField[]
  note: string
  is_active: boolean
  sort_order: string
}

function customFieldsFromJson(cf: unknown): CustomField[] {
  if (!cf || typeof cf !== 'object' || Array.isArray(cf)) {
    return []
  }
  return Object.entries(cf as Record<string, unknown>).map(([key, value]) => ({
    key,
    value: String(value ?? ''),
  }))
}

function draftFromVehicle(
  v: CatalogVehicle | null,
  defaultCategoryId: string,
): VehicleDraft {
  return {
    category_id: v?.category_id ?? defaultCategoryId,
    description: v?.description ?? '',
    model: v?.model ?? '',
    fob_usd: v?.fob_usd != null ? String(v.fob_usd) : '',
    purchase_price_china:
      v?.purchase_price_china != null ? String(v.purchase_price_china) : '',
    dimensions: v?.dimensions ?? '',
    qty_per_40hq: v?.qty_per_40hq != null ? String(v.qty_per_40hq) : '',
    condition: (v?.condition as 'new' | 'used' | null) ?? '',
    year: v?.year != null ? String(v.year) : '',
    fuel_type: (v?.fuel_type as CatalogFuelType | null) ?? '',
    custom_fields: customFieldsFromJson(v?.custom_fields),
    note: v?.note ?? '',
    is_active: v?.is_active ?? true,
    sort_order: v?.sort_order != null ? String(v.sort_order) : '0',
  }
}

function numOrNull(v: string): number | null {
  const t = v.trim()
  if (!t) {
    return null
  }
  const n = Number(t)
  return Number.isFinite(n) ? n : null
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

  const set = <K extends keyof VehicleDraft>(k: K, val: VehicleDraft[K]) =>
    setDraft((d) => ({ ...d, [k]: val }))

  // ── Imágenes (commit diferido: se suben al bucket sólo al guardar) ──
  const [imgItems, setImgItems] = useState<ImgItem[]>([])
  const [imgLoading, setImgLoading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [overIdx, setOverIdx] = useState<number | null>(null)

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
      const supabase = createClient()
      const { data } = await supabase
        .from('catalog_vehicle_images')
        .select('url, sort_order')
        .eq('catalog_vehicle_id', vehicle.id)
        .order('sort_order')
      if (cancelled) {
        return
      }
      setImgItems(
        (data ?? []).map((r) => ({
          kind: 'existing' as const,
          url: r.url as string,
        })),
      )
      setImgLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [open, vehicle?.id])

  function addFiles(files: File[]) {
    if (!files.length) {
      return
    }
    setImgItems((prev) => [
      ...prev,
      ...files.map((file) => ({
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

  function makeImgPrimary(i: number) {
    setImgItems((prev) => {
      if (i === 0) {
        return prev
      }
      const n = [...prev]
      const [it] = n.splice(i, 1)
      if (!it) {
        return prev
      }
      n.unshift(it)
      return n
    })
  }

  function dropImg(i: number) {
    const from = dragIdx
    setDragIdx(null)
    setOverIdx(null)
    if (from === null || from === i) {
      return
    }
    setImgItems((prev) => {
      const n = [...prev]
      const [it] = n.splice(from, 1)
      if (!it) {
        return prev
      }
      n.splice(i, 0, it)
      return n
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
    setSaving(true)
    // Nunca null: custom_fields es jsonb NOT NULL en DB (default '{}' solo
    // aplica si la clave se omite, no si llega null).
    const customFieldsObj =
      draft.custom_fields.length > 0
        ? Object.fromEntries(
            draft.custom_fields
              .filter((f) => f.key.trim())
              .map((f) => [f.key.trim(), f.value]),
          )
        : {}

    const payload = {
      category_id: draft.category_id,
      description: draft.description.trim(),
      model: draft.model.trim() || null,
      fob_usd: numOrNull(draft.fob_usd),
      purchase_price_china: numOrNull(draft.purchase_price_china),
      dimensions: draft.dimensions.trim() || null,
      qty_per_40hq: numOrNull(draft.qty_per_40hq),
      condition: (draft.condition || null) as 'new' | 'used' | null,
      year: numOrNull(draft.year),
      fuel_type: (draft.fuel_type || null) as CatalogFuelType | null,
      custom_fields: customFieldsObj,
      note: draft.note.trim() || null,
      is_active: draft.is_active,
      sort_order: numOrNull(draft.sort_order) ?? 0,
    }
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
        const supabase = createClient()
        const orderedUrls: string[] = []
        for (const it of imgItems) {
          if (it.kind === 'existing') {
            orderedUrls.push(it.url)
          } else {
            orderedUrls.push(
              (await uploadCatalogImageByHash(supabase, it.file)).url,
            )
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={vehicle ? 'Editar vehículo' : 'Nuevo vehículo'}
      size="lg"
    >
      <div className="space-y-4">
        <Field label="Categoría *">
          <select
            value={draft.category_id}
            onChange={(e) => set('category_id', e.target.value)}
            className="select text-sm"
          >
            <option value="">—</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Descripción / nombre *">
          <input
            value={draft.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="Ej. BYD Song Plus DM-i 2025 Champion Edition"
            className="input text-sm"
            autoFocus
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Modelo">
            <input
              value={draft.model}
              onChange={(e) => set('model', e.target.value)}
              className="input text-sm"
            />
          </Field>
          <Field label="Condición">
            <select
              value={draft.condition}
              onChange={(e) =>
                set('condition', e.target.value as VehicleDraft['condition'])
              }
              className="select text-sm"
            >
              <option value="">—</option>
              <option value="new">Nuevo</option>
              <option value="used">Usado</option>
            </select>
          </Field>
          <Field label="Precio compra China (USD)">
            <input
              type="number"
              step="0.01"
              value={draft.purchase_price_china}
              onChange={(e) => set('purchase_price_china', e.target.value)}
              className="input tabular text-sm"
            />
          </Field>
          <Field label="FOB (USD)">
            <input
              type="number"
              step="0.01"
              value={draft.fob_usd}
              onChange={(e) => set('fob_usd', e.target.value)}
              className="input tabular text-sm"
            />
          </Field>
          <Field label="Dimensiones">
            <input
              value={draft.dimensions}
              onChange={(e) => set('dimensions', e.target.value)}
              className="input text-sm"
            />
          </Field>
          <Field label="Cantidad / 40HQ">
            <input
              type="number"
              value={draft.qty_per_40hq}
              onChange={(e) => set('qty_per_40hq', e.target.value)}
              className="input tabular text-sm"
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
          <Field label="Combustible">
            <select
              value={draft.fuel_type}
              onChange={(e) =>
                set('fuel_type', e.target.value as VehicleDraft['fuel_type'])
              }
              className="select text-sm"
            >
              <option value="">—</option>
              <option value="electric">Eléctrico</option>
              <option value="hybrid">Híbrido</option>
              <option value="plugin_hybrid">Híbrido enchufable</option>
              <option value="gasoline">Gasolina</option>
              <option value="diesel">Diésel</option>
              <option value="other">Otro</option>
            </select>
          </Field>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-(--color-ink-soft)">
            Campos adicionales
          </label>
          <div className="space-y-1">
            {draft.custom_fields.map((f, i) => (
              <div key={i} className="flex gap-1">
                <input
                  value={f.key}
                  onChange={(e) => {
                    const next = [...draft.custom_fields]
                    next[i] = { ...next[i]!, key: e.target.value }
                    set('custom_fields', next)
                  }}
                  placeholder="Clave"
                  className="input text-sm w-36"
                />
                <input
                  value={f.value}
                  onChange={(e) => {
                    const next = [...draft.custom_fields]
                    next[i] = { ...next[i]!, value: e.target.value }
                    set('custom_fields', next)
                  }}
                  placeholder="Valor"
                  className="input text-sm flex-1"
                />
                <button
                  type="button"
                  onClick={() =>
                    set(
                      'custom_fields',
                      draft.custom_fields.filter((_, idx) => idx !== i),
                    )
                  }
                  className="btn btn-ghost btn-sm text-(--color-rust) px-2"
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                set('custom_fields', [
                  ...draft.custom_fields,
                  { key: '', value: '' },
                ])
              }
              className="btn btn-ghost btn-sm text-sm"
            >
              + Agregar campo
            </button>
          </div>
        </div>

        {/* ── Imágenes ── */}
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="block text-sm font-medium text-(--color-ink-soft)">
              Imágenes
            </label>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="btn btn-ghost btn-sm gap-1"
            >
              <Upload size={14} /> Subir
            </button>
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
          </div>
          {imgLoading ? (
            <p className="py-3 text-center text-sm text-(--color-ink-faint)">
              <Loader2 size={14} className="mr-1 inline animate-spin" />
              Cargando imágenes…
            </p>
          ) : imgItems.length === 0 ? (
            <p className="py-3 text-center text-sm italic text-(--color-ink-faint)">
              Sin imágenes. Usa &ldquo;Subir&rdquo; para agregar.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {imgItems.map((it, i) => {
                const src = it.kind === 'existing' ? it.url : it.preview
                return (
                  <div
                    key={i}
                    draggable
                    onDragStart={() => setDragIdx(i)}
                    onDragOver={(e) => {
                      e.preventDefault()
                      setOverIdx(i)
                    }}
                    onDrop={() => dropImg(i)}
                    onDragEnd={() => {
                      setDragIdx(null)
                      setOverIdx(null)
                    }}
                    className={cn(
                      'group relative overflow-hidden rounded-lg border transition-all',
                      overIdx === i && dragIdx !== i
                        ? 'border-(--color-copper) ring-1 ring-(--color-copper)'
                        : 'border-(--color-line)',
                      dragIdx === i && 'opacity-40',
                    )}
                  >
                    <span className="absolute left-1 top-1 z-10 cursor-grab rounded bg-black/60 p-0.5 text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <GripVertical size={13} />
                    </span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt={`Foto ${i + 1}`}
                      className="aspect-video w-full object-cover"
                    />
                    {i === 0 ? (
                      <span className="absolute bottom-1 left-1 flex items-center gap-0.5 rounded bg-(--color-copper)/90 px-1.5 py-0.5 text-[0.6rem] font-semibold text-white">
                        <Star size={9} fill="currentColor" /> Principal
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => makeImgPrimary(i)}
                        title="Hacer principal"
                        className="absolute bottom-1 left-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity hover:bg-(--color-copper) group-hover:opacity-100"
                      >
                        <Star size={11} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeImg(i)}
                      title="Eliminar"
                      className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity hover:bg-red-600 group-hover:opacity-100"
                    >
                      <X size={12} />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            Arrastra para reordenar · la primera es la principal · se suben al
            guardar
          </p>
        </div>

        <Field label="Nota">
          <textarea
            value={draft.note}
            onChange={(e) => set('note', e.target.value)}
            rows={2}
            className="input text-sm"
          />
        </Field>

        <div className="flex flex-wrap items-center gap-4">
          <Field label="Orden">
            <input
              type="number"
              value={draft.sort_order}
              onChange={(e) => set('sort_order', e.target.value)}
              className="input tabular w-24 text-sm"
            />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input
              type="checkbox"
              checked={draft.is_active}
              onChange={(e) => set('is_active', e.target.checked)}
            />
            Activo
          </label>
        </div>

        <div className="flex gap-2 border-t border-(--color-line) pt-4">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="btn btn-copper btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}{' '}
            {vehicle ? 'Guardar cambios' : 'Crear vehículo'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  )
}
