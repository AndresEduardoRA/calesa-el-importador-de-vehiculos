'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, X, Star } from 'lucide-react'
import {
  VehicleCombobox,
  type VehiclePick,
} from '@/features/vehiculos/components/subs/vehicle-combobox'
import type { ActionResult } from '@/features/leads/types'
import type { Vehicle, VehicleInterest } from '@/types/database'

type VehicleRow = Pick<
  Vehicle,
  'id' | 'name' | 'lot' | 'image_url' | 'source_url'
>

type VehicleInterestWithVehicle = Pick<
  VehicleInterest,
  'id' | 'vehicle_id' | 'is_active' | 'note' | 'created_at'
> & {
  vehicle: VehicleRow | VehicleRow[] | null
}

export function VehicleInterestsPanel({
  interests: initialInterests,
  canAdd,
  onAdd,
  onRemove,
}: {
  interests: VehicleInterestWithVehicle[]
  /** `vehicle_interests: insertar` ahora exige `can_write_lead()` (creador o
   * asesor con acceso vigente al lead) — sin esto, un viewer sin escritura
   * vería el formulario de alta y fallaría al enviarlo. Quitar un interés
   * (`vehicle_interests: editar`) no se tocó y queda sin gate, como ya
   * estaba. */
  canAdd: boolean
  onAdd: (vehicleId: string, note?: string | null) => Promise<ActionResult>
  onRemove: (vehicleId: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [interests, setInterests] = useState(initialInterests)
  const [selectedVehicle, setSelectedVehicle] = useState<VehiclePick>(null)
  const [addNote, setAddNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)

  // Sincroniza con el prop cuando cambia (p.ej. tras router.refresh()),
  // ajustando el estado durante el render en vez de en un efecto.
  const [prevInitialInterests, setPrevInitialInterests] =
    useState(initialInterests)
  if (initialInterests !== prevInitialInterests) {
    setPrevInitialInterests(initialInterests)
    setInterests(initialInterests)
  }

  async function handleAdd() {
    if (!selectedVehicle) {
      return
    }
    setSaving(true)
    const res = await onAdd(selectedVehicle.id, addNote || null)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Vehículo de interés agregado')
    setSelectedVehicle(null)
    setAddNote('')
    router.refresh()
  }

  async function handleRemove(vehicleId: string) {
    setRemoving(vehicleId)
    const res = await onRemove(vehicleId)
    setRemoving(null)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setInterests((prev) => prev.filter((i) => i.vehicle_id !== vehicleId))
    toast.success('Eliminado de vehículos de interés')
    router.refresh()
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Star size={16} className="text-(--color-copper)" />
        <h2 className="font-semibold">
          Vehículos de interés
          {interests.length > 0 && (
            <span className="ml-2 rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
              {interests.length}
            </span>
          )}
        </h2>
      </div>

      {interests.length > 0 ? (
        <ul className="space-y-2">
          {interests.map((i) => {
            const v = Array.isArray(i.vehicle)
              ? (i.vehicle[0] ?? null)
              : i.vehicle
            return (
              <li
                key={i.id}
                className="flex items-center gap-3 rounded border border-(--color-line) bg-(--color-surface-2) p-2.5"
              >
                {v?.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={v.image_url}
                    alt={v?.name ?? ''}
                    className="h-10 w-14 shrink-0 rounded object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded bg-(--color-surface-3)">
                    <Star size={14} className="text-(--color-ink-faint)" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  {v ? (
                    <a
                      href={`/vehiculos/usa/${v.id}`}
                      className="block text-sm font-medium hover:underline"
                    >
                      {v.name}
                    </a>
                  ) : (
                    <span className="text-sm text-(--color-ink-faint)">
                      Vehículo eliminado
                    </span>
                  )}
                  {v?.lot && (
                    <p className="text-xs text-(--color-ink-faint)">
                      Lote {v.lot}
                    </p>
                  )}
                  {i.note && (
                    <p className="mt-0.5 text-xs text-(--color-ink-soft)">
                      {i.note}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(i.vehicle_id)}
                  disabled={removing === i.vehicle_id}
                  className="shrink-0 text-(--color-ink-faint) hover:text-(--color-rust) disabled:opacity-50"
                  title="Quitar de intereses"
                >
                  {removing === i.vehicle_id ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <X size={13} />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">
          Ningún vehículo de interés registrado.
        </p>
      )}

      {canAdd && (
        <div className="space-y-2 border-t border-(--color-line) pt-3">
          <p className="text-xs font-medium text-(--color-ink-soft)">
            Agregar vehículo de interés
          </p>
          <VehicleCombobox
            value={selectedVehicle}
            onChange={setSelectedVehicle}
          />
          {selectedVehicle && (
            <>
              <input
                type="text"
                className="input text-sm"
                placeholder="Nota (opcional)"
                value={addNote}
                onChange={(e) => setAddNote(e.target.value)}
              />
              <button
                type="button"
                onClick={handleAdd}
                disabled={saving}
                className="btn btn-copper btn-sm"
              >
                {saving && <Loader2 size={13} className="animate-spin" />}{' '}
                Agregar
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
