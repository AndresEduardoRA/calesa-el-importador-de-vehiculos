'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  VehicleCombobox,
  type VehiclePick,
} from '@/features/vehiculos/components/subs/vehicle-combobox'
import type { OppForBoard } from '../../types'

type ActionResult = { ok?: boolean; error?: string }

export function VehicleLinker({
  opp,
  onLink,
  onUnlink,
  onClose,
}: {
  opp: OppForBoard
  onLink: (oppId: string, vehicleId: string) => Promise<ActionResult>
  onUnlink: (oppId: string) => Promise<ActionResult>
  onClose: () => void
}) {
  const router = useRouter()
  const [pick, setPick] = useState<VehiclePick>(
    opp.vehicleId
      ? { id: opp.vehicleId, name: opp.vehicleName ?? '', lot: '' }
      : null,
  )
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    let res: ActionResult
    if (pick) {
      res = await onLink(opp.id, pick.id)
    } else if (opp.vehicleId) {
      res = await onUnlink(opp.id)
    } else {
      onClose()
      return
    }
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(pick ? 'Vehículo vinculado' : 'Vehículo desvinculado')
    onClose()
    router.refresh()
  }

  return (
    <div className="mt-2 space-y-1.5 border-t border-(--color-line) pt-2">
      <VehicleCombobox
        value={pick}
        onChange={setPick}
        placeholder="Buscar vehículo…"
      />
      <div className="flex gap-1">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="flex items-center gap-1 rounded bg-(--color-copper) px-2 py-1 text-xs text-white transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {saving && <Loader2 size={10} className="animate-spin" />} Guardar
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-xs text-(--color-ink-soft) hover:bg-(--color-surface-2)"
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}
