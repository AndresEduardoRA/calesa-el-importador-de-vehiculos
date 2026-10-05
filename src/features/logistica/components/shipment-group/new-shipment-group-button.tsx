'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  VehicleCombobox,
  type VehiclePick,
} from '@/features/vehiculos/components/subs/vehicle-combobox'
import { setVehicleShipmentReference } from '../../actions/shipment-group-actions'
import {
  fetchVehicleShipmentReference,
  searchShipmentGroupVehicles,
} from '../../queries/shipment-group-vehicles.client'
import {
  MAX_REFERENCE,
  cleanReference,
  shipmentGroupHref,
  shipmentGroupKey,
} from '../../lib/shipment-groups'

/**
 * «Nuevo embarque»: un embarque no es una fila propia, nace cuando un vehículo recibe la
 * referencia. Pide la referencia (booking / BL) y el primer vehículo, le carga la referencia en su
 * transporte —con las mismas reglas que «Agregar vehículo» (H9 y H2 en la base)— y lleva a la
 * página del embarque. Si la referencia ya existe, el vehículo se suma a ese embarque.
 */
export function NewShipmentGroupButton({
  scopedSearch = true,
}: {
  /** Sin `logistics.read.all`: los buscadores de «Agregar vehículo» ofrecen
   *  sólo los propios (H11). Por defecto recorta. */
  scopedSearch?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-primary"
      >
        <Plus size={16} /> Nuevo embarque
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Nuevo embarque"
        subtitle="Un embarque son los vehículos que comparten la referencia (booking / BL)."
      >
        {open && (
          <NewGroupForm
            onClose={() => setOpen(false)}
            scopedSearch={scopedSearch}
          />
        )}
      </Modal>
    </>
  )
}

function NewGroupForm({
  onClose,
  scopedSearch,
}: {
  onClose: () => void
  scopedSearch: boolean
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [pending, startTransition] = useTransition()
  const [reference, setReference] = useState('')
  const [vehicle, setVehicle] = useState<VehiclePick>(null)
  const clean = cleanReference(reference)

  function submit() {
    if (!clean || !vehicle) {
      return
    }
    startTransition(async () => {
      const previous = await fetchVehicleShipmentReference(vehicle.id)
      if (previous && shipmentGroupKey(previous) !== shipmentGroupKey(clean)) {
        const accepted = await confirm(
          `${vehicle.name} está en el embarque ${previous}. Si seguís, pasa de ${previous} a ${clean}: su referencia cambia.`,
          { title: 'Pasar de embarque', confirmLabel: `Pasar a ${clean}` },
        )
        if (!accepted) {
          return
        }
      }
      const res = await setVehicleShipmentReference({
        vehicleId: vehicle.id,
        reference: clean,
      })
      if (res.error) {
        toastError(res.error)
        return
      }
      toast.success(`Embarque ${clean} con ${vehicle.name}`)
      onClose()
      router.push(shipmentGroupHref(clean))
    })
  }

  return (
    <form
      aria-label="Nuevo embarque"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      className="space-y-3"
    >
      {dialog}
      <Field label="Referencia (booking / BL) *">
        <input
          name="booking_reference"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          maxLength={MAX_REFERENCE}
          disabled={pending}
          className="input"
          autoFocus
        />
      </Field>
      <Field
        label="Primer vehículo *"
        hint="Se ofrecen los vehículos en fases donde se puede asignar contenedor y referencia."
      >
        <VehicleCombobox
          value={vehicle}
          onChange={setVehicle}
          placeholder="Buscar vehículo…"
          search={(query, offset) =>
            searchShipmentGroupVehicles(query, offset, scopedSearch)
          }
        />
      </Field>
      <div className="flex gap-2 border-t border-(--color-line) pt-3">
        <button
          type="submit"
          disabled={pending || !clean || !vehicle}
          className="btn btn-copper btn-sm"
        >
          {pending && <Loader2 size={14} className="animate-spin" />} Crear
          embarque
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
