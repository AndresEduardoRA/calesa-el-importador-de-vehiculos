'use client'

import { useRef, useState } from 'react'
import {
  AlertTriangle,
  Car,
  Check,
  Download,
  Loader2,
  RotateCcw,
} from 'lucide-react'
import type { CopartScrapedData } from '@/features/vehiculos/actions/actions-copart'
import {
  lookupVehicleByLot,
  updateVehicleFromForm,
} from '@/features/vehiculos/actions/vehicle-crud'
import {
  VehicleFormCards,
  type VehicleFormDefaults,
} from '@/features/vehiculos/components/subs/vehicle-form-cards'
import { Modal } from '@/components/ui/modal'
import { useScrapingStore } from '@/features/cotizaciones/stores/scraping-store'
import { normalizeCopartInput } from '@/features/cotizaciones/usa/utils/copart-input'
import { toCopartUrl } from '@/features/cotizaciones/usa/utils/url'
import type { LinkedVehicle } from '../../types'

const MIN_YEAR = 2025

type ExistingVehicle = Pick<
  LinkedVehicle,
  'id' | 'lot' | 'name' | 'image_url'
> & { id: string }

function scrapedToDefaults(
  lot: string,
  data?: CopartScrapedData,
): VehicleFormDefaults {
  if (!data) {
    return { lot }
  }
  return {
    lot: data.lot ?? lot,
    name: data.name,
    year: data.year != null ? String(data.year) : undefined,
    color: data.color,
    transmission: data.transmission,
    mileage: data.mileage != null ? String(data.mileage) : undefined,
    location: data.location,
    engine_type: data.engine_type,
    cylinders: data.cylinders,
    drivetrain: data.drivetrain,
    fuel_type:
      data.fuel_type?.toLowerCase() === 'gas' ? 'gasolina' : data.fuel_type,
    has_key: data.has_key != null ? String(data.has_key) : undefined,
    title_code: data.title_code,
    run_and_drive:
      data.run_and_drive != null ? String(data.run_and_drive) : undefined,
    image_url: data.images?.[0],
    image_url_2: data.images?.[1],
    image_url_3: data.images?.[2],
    image_url_4: data.images?.[3],
    image_url_5: data.images?.[4],
    auction_date: data.auction_date,
    auction_end_at: data.auction_end_at,
    yard_time_zone: data.yard_time_zone,
    buy_now_price:
      data.buy_now_price != null ? String(data.buy_now_price) : undefined,
    estimated_retail_value:
      data.estimated_retail_value != null
        ? String(data.estimated_retail_value)
        : undefined,
    primary_damage: data.primary_damage,
    secondary_damage: data.secondary_damage,
    vehicle_type: data.vehicle_type,
    body_style: data.body_style,
  }
}

export function ScrapedVehicleModal({
  lot,
  data,
  sourceUrl,
  vehicleId,
  editDefaults,
  onSave,
  onSelectExisting,
  onClose,
  onIgnoreIncomplete,
  warnEmpty,
}: {
  lot: string
  data?: CopartScrapedData
  sourceUrl?: string | undefined
  vehicleId?: string | undefined
  editDefaults?: VehicleFormDefaults
  onSave: (vehicle: LinkedVehicle) => void
  /** Vincula un vehículo que ya existe en la BD (encontrado por lote). */
  onSelectExisting?: ((vehicle: ExistingVehicle) => void) | undefined
  onClose: () => void
  onIgnoreIncomplete?: (() => void) | undefined
  warnEmpty?: boolean
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const isEdit = !!vehicleId
  // Alta manual (sin scrape ni edición): muestra el importador de Copart arriba.
  const isManual = !isEdit && !data

  // ── Importador de Copart (solo en alta manual) ──────────────────────────
  const byLot = useScrapingStore((s) => s.byLot)
  const setCurrentLot = useScrapingStore((s) => s.setCurrentLot)
  const importLot = useScrapingStore((s) => s.importLot)
  // Restaura el lote en curso/resuelto al reabrir el modal (no relanza nada).
  const [activeLot, setActiveLot] = useState<string | null>(
    () => useScrapingStore.getState().currentLot,
  )
  const [importInput, setImportInput] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [existing, setExisting] = useState<ExistingVehicle | null>(null)

  const lotState = activeLot ? byLot[activeLot] : undefined
  const importing = lotState?.status === 'loading' || checking
  const importedData = lotState?.status === 'done' ? lotState.data : null

  async function handleImport(force = false) {
    const parsed = normalizeCopartInput(importInput)
    if ('error' in parsed) {
      setImportError(parsed.error)
      return
    }
    setImportError(null)
    setExisting(null)
    const targetLot = parsed.lot
    setActiveLot(targetLot)
    setCurrentLot(targetLot)

    // Comprobar PRIMERO en la BD: si el lote ya existe, no scrapear.
    if (!force) {
      setChecking(true)
      const { vehicle } = await lookupVehicleByLot(targetLot)
      setChecking(false)
      if (vehicle?.id) {
        setExisting({ ...vehicle, id: vehicle.id })
        return
      }
    }
    await importLot(targetLot, { force })
  }

  function clearImport() {
    setActiveLot(null)
    setCurrentLot(null)
    setImportInput('')
    setImportError(null)
    setExisting(null)
  }

  const effectiveSourceUrl =
    importedData && activeLot ? toCopartUrl(activeLot) : sourceUrl

  const defaults: VehicleFormDefaults = importedData
    ? scrapedToDefaults(activeLot!, importedData)
    : (editDefaults ?? scrapedToDefaults(lot, data))
  const formKey = importedData ? `imp-${activeLot}` : 'base'

  const modalTitle = isEdit
    ? 'Editar vehículo'
    : data
      ? 'Confirmar vehículo importado'
      : 'Crear vehículo'

  async function handleSave(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!formRef.current) {
      return
    }
    const fd = new FormData(formRef.current)

    const lotVal = (fd.get('lot') as string)?.trim()
    const nameVal = (fd.get('name') as string)?.trim()
    const yearVal = (fd.get('year') as string)?.trim()

    const newErrors: Record<string, string> = {}
    if (!lotVal) {
      newErrors.lot = 'El lote es obligatorio.'
    }
    if (!nameVal) {
      newErrors.name = 'El nombre es obligatorio.'
    }
    if (yearVal) {
      const y = parseInt(yearVal, 10)
      if (!isNaN(y) && y < MIN_YEAR) {
        newErrors.year = `Año ${y} no permitido. Solo vehículos del año ${MIN_YEAR} en adelante.`
      }
    }
    if (Object.keys(newErrors).length > 0) {
      setFieldErrors(newErrors)
      return
    }
    setFieldErrors({})

    const imageUrl = (fd.get('image_url') as string) || null

    if (isEdit) {
      setSaving(true)
      setError(null)
      const res = await updateVehicleFromForm(vehicleId!, fd)
      setSaving(false)
      if (res.error) {
        setError(res.error)
        return
      }
      onSave({
        id: vehicleId!,
        lot: lotVal,
        name: nameVal,
        image_url: imageUrl,
      })
    } else {
      // Deferred: no DB write yet — caller saves on "Guardar cotización".
      const pendingFields: Record<string, string> = {}
      for (const [key, value] of fd.entries()) {
        if (typeof value === 'string') {
          pendingFields[key] = value
        }
      }
      onSave({
        lot: lotVal,
        name: nameVal,
        image_url: imageUrl,
        pendingFields,
        ...(effectiveSourceUrl ? { pendingSourceUrl: effectiveSourceUrl } : {}),
      })
    }
  }

  return (
    <Modal open={true} onClose={onClose} title={modalTitle} size="2xl">
      <form ref={formRef} onSubmit={handleSave}>
        <div className="max-h-[65vh] space-y-4 overflow-y-auto pb-2">
          {/* ── Importador de Copart (pegar link o número de lote) ────────── */}
          {isManual && (
            <div className="space-y-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
              <p className="text-xs font-medium text-(--color-ink-soft)">
                Importar desde Copart (opcional)
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={importInput}
                  onChange={(e) => {
                    setImportInput(e.target.value)
                    setImportError(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleImport()
                    }
                  }}
                  placeholder="Pega el enlace o el número de lote…"
                  className="input h-9 flex-1 text-sm"
                />
                <button
                  type="button"
                  onClick={() => handleImport()}
                  disabled={importing || importInput.trim().length === 0}
                  className="btn btn-copper btn-sm shrink-0 gap-1.5"
                >
                  {importing ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  Traer datos
                </button>
              </div>

              {importError && (
                <p className="flex items-center gap-1.5 text-xs text-(--color-rust)">
                  <AlertTriangle size={13} /> {importError}
                </p>
              )}

              {/* Lote ya existente en la BD */}
              {existing && (
                <div className="flex items-center gap-3 rounded-md border border-amber-300/70 bg-amber-50 p-2.5 dark:border-amber-700/50 dark:bg-amber-900/20">
                  {existing.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={existing.image_url}
                      alt=""
                      className="h-11 w-14 shrink-0 rounded object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-14 shrink-0 items-center justify-center rounded bg-(--color-surface-3) text-(--color-ink-faint)">
                      <Car size={16} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {existing.name}
                    </p>
                    <p className="text-xs text-(--color-ink-soft)">
                      Ya existe · Lote {existing.lot}
                    </p>
                  </div>
                  {onSelectExisting && (
                    <button
                      type="button"
                      onClick={() => onSelectExisting(existing)}
                      className="btn btn-copper btn-sm shrink-0"
                    >
                      Seleccionar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleImport(true)}
                    className="btn btn-ghost btn-sm shrink-0 gap-1"
                    title="Scrapear de nuevo aunque ya exista"
                  >
                    <RotateCcw size={13} /> Actualizar
                  </button>
                </div>
              )}

              {/* Error de scraping */}
              {lotState?.status === 'error' && lotState.errorMessage && (
                <p className="flex items-center gap-1.5 text-xs text-(--color-rust)">
                  <AlertTriangle size={13} /> {lotState.errorMessage}
                </p>
              )}

              {/* Importado con éxito */}
              {importedData && (
                <div className="flex items-center gap-2 text-xs text-green-700 dark:text-green-400">
                  <Check size={14} />
                  <span className="flex-1">
                    Datos importados de Copart · revisa y ajusta abajo.
                  </span>
                  <button
                    type="button"
                    onClick={clearImport}
                    className="font-medium underline hover:no-underline"
                  >
                    Limpiar
                  </button>
                </div>
              )}
            </div>
          )}

          <VehicleFormCards
            key={formKey}
            defaults={defaults}
            mode={isManual && !importedData ? 'manual' : 'full'}
            fieldErrors={fieldErrors}
            onClearError={(k) =>
              setFieldErrors((prev) => {
                const { [k]: _drop, ...rest } = prev
                return rest
              })
            }
            onIgnoreIncomplete={onIgnoreIncomplete}
            warnEmpty={warnEmpty}
          />
          {error && <p className="text-sm text-(--color-rust)">{error}</p>}
        </div>

        <div className="mt-2 -mx-4 flex justify-end gap-2 border-t border-(--color-line) px-4 pt-3">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn btn-copper gap-1.5"
          >
            {saving ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Check size={14} />
            )}
            {isEdit ? 'Guardar cambios' : 'Guardar y vincular'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
