'use client'

import { useState } from 'react'
import { Loader2, Save } from 'lucide-react'
import type { Vehicle } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'
import { VehicleFormCards } from '@/features/vehiculos/components/vehicle-form/vehicle-form-cards'
import type { VehicleFormDefaults } from '@/features/vehiculos/components/vehicle-form/types'

function toDefaults(v?: Partial<Vehicle>): VehicleFormDefaults {
  if (!v) {
    return {}
  }
  return {
    lot: v.lot ?? '',
    name: v.name ?? '',
    source_url: v.source_url ?? '',
    vin: v.vin ?? '',
    year: v.year != null ? String(v.year) : '',
    transmission: v.transmission ?? '',
    color: v.color ?? '',
    mileage: v.mileage != null ? String(v.mileage) : '',
    location: v.location ?? '',
    engine_type: v.engine_type ?? '',
    drivetrain: v.drivetrain ?? '',
    fuel_type:
      v.fuel_type?.toLowerCase() === 'gas' ? 'Gasolina' : (v.fuel_type ?? ''),
    title_code: v.title_code ?? '',
    run_and_drive: v.run_and_drive != null ? String(v.run_and_drive) : 'false',
    image_url: v.image_url ?? '',
    image_url_2: v.image_url_2 ?? '',
    image_url_3: v.image_url_3 ?? '',
    image_url_4: v.image_url_4 ?? '',
    image_url_5: v.image_url_5 ?? '',
    auction_date: v.auction_date ?? '',
    auction_end_at: v.auction_end_at ?? '',
    yard_time_zone: v.yard_time_zone ?? undefined,
    auction_note: v.auction_note ?? '',
    sale_status: v.sale_status ?? 'UNKNOWN',
    sale_flags: v.sale_flags ?? [],
  }
}

export function VehicleForm({
  action,
  defaults,
  onSuccess,
  onCancel,
}: {
  action: (fd: FormData) => Promise<ActionResult>
  defaults?: Partial<Vehicle>
  /** La action ya no navega: quien monta el formulario decide qué sigue. */
  onSuccess?: (() => void) | undefined
  onCancel?: (() => void) | undefined
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(fd: FormData) {
    setSaving(true)
    setError(null)
    try {
      const res = await action(fd)
      if (res.error) {
        setError(res.error)
        setSaving(false)
        return
      }
      onSuccess?.()
      setSaving(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al guardar')
      setSaving(false)
    }
  }

  return (
    <form action={onSubmit}>
      <div className="space-y-4">
        <VehicleFormCards defaults={toDefaults(defaults)} />

        {error && (
          <p className="rounded border border-(--color-rust) bg-(--color-rust-soft) px-3 py-2 text-sm text-(--color-rust)">
            {error}
          </p>
        )}
      </div>

      <div className="mt-2 -mx-4 flex justify-end gap-2 border-t border-(--color-line) px-4 pt-3">
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn btn-ghost">
            Cancelar
          </button>
        )}
        <button type="submit" disabled={saving} className="btn btn-copper">
          {saving ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Save size={16} />
          )}
          Guardar
        </button>
      </div>
    </form>
  )
}
