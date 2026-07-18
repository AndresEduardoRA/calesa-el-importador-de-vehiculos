'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Save } from 'lucide-react'
import type { Vehicle } from '@/types/database'
import { VehicleFormCards } from '@/features/vehiculos/components/vehicle-form/vehicle-form-cards'
import type { VehicleFormDefaults } from '@/features/vehiculos/components/vehicle-form/types'

function toDefaults(v?: Partial<Vehicle>): VehicleFormDefaults {
  if (!v) {
    return {}
  }
  // Sin conversión de zona: mostramos la hora tal como está guardada (hora de
  // pared del yard). Sólo normalizamos el formato a "YYYY-MM-DDTHH:mm".
  const wallClock = (ts?: string | null) => {
    if (!ts) {
      return ''
    }
    const m = ts.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/)
    return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : ''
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
    auction_end_at: wallClock(v.auction_end_at),
    auction_note: v.auction_note ?? '',
    sale_status: v.sale_status ?? 'UNKNOWN',
    sale_flags: v.sale_flags ?? [],
  }
}

export function VehicleForm({
  action,
  defaults,
}: {
  action: (fd: FormData) => Promise<void>
  defaults?: Partial<Vehicle>
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(fd: FormData) {
    setSaving(true)
    setError(null)
    try {
      await action(fd)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al guardar')
      setSaving(false)
    }
  }

  return (
    <form action={onSubmit} className="space-y-6">
      <VehicleFormCards defaults={toDefaults(defaults)} />

      {error && (
        <p className="rounded border border-(--color-rust) bg-(--color-rust-soft) px-3 py-2 text-sm text-(--color-rust)">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => router.back()}
          className="btn btn-ghost"
        >
          Cancelar
        </button>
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
