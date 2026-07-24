'use client'

import { useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import type { CopartScrapedData } from '@/features/vehiculos/actions/actions-copart'
import { updateVehicleFromForm } from '@/features/vehiculos/actions/vehicle-crud'
import {
  VehicleFormCards,
  type VehicleFormDefaults,
} from '@/features/vehiculos/components/subs/vehicle-form-cards'
import { Modal } from '@/components/ui/modal'
import type { LinkedVehicle } from '../../types'

const MIN_YEAR = 2025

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
  onClose: () => void
  onIgnoreIncomplete?: (() => void) | undefined
  warnEmpty?: boolean
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const isEdit = !!vehicleId
  // Alta manual: sin scrape (data) ni edición. El importador de Copart vive
  // ahora en el modal de vehículo; aquí solo se confirma/crea/edita.
  const isManual = !isEdit && !data

  const defaults: VehicleFormDefaults =
    editDefaults ?? scrapedToDefaults(lot, data)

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
        ...(sourceUrl ? { pendingSourceUrl: sourceUrl } : {}),
      })
    }
  }

  return (
    <Modal open={true} onClose={onClose} title={modalTitle} size="2xl">
      <form ref={formRef} onSubmit={handleSave}>
        <div className="max-h-[65vh] space-y-4 overflow-y-auto pb-2">
          <VehicleFormCards
            defaults={defaults}
            mode={isManual ? 'manual' : 'full'}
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
