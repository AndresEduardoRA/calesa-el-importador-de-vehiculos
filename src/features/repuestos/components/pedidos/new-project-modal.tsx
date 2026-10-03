'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Field } from '@/components/ui/ui'
import { LeadCombobox } from '@/features/leads/components/lead-combobox'
import {
  VehicleCombobox,
  type VehiclePick,
} from '@/features/vehiculos/components/subs/vehicle-combobox'
import { createPartProject } from '../../actions/project-actions'

type VehicleSource = 'inventory' | 'external'

interface LeadPick {
  id: string
  name: string
}

const SOURCE_OPTIONS = [
  { value: 'inventory', label: 'Del inventario' },
  { value: 'external', label: 'Vehículo externo' },
] as const

/**
 * El alta de un proyecto de repuestos: el vehículo (del inventario, o externo con
 * su etiqueta y su VIN), el cliente —dato propio: nombre obligatorio, teléfono
 * opcional— y un lead opcional.
 *
 * **El selector de leads sólo ofrece los que la persona ve** (`searchLeads` lee
 * `leads_safe` con su RLS) y la base lo vuelve a exigir al guardar: un lead que no
 * ve se rechaza con un mensaje que no confirma si existe. Ese mensaje (y el de
 * «ese vehículo ya tiene un proyecto») se muestra tal cual, en el propio modal.
 *
 * Elegir un lead rellena el nombre del cliente si todavía está vacío; no pisa lo
 * que ya se escribió. El teléfono del lead no se copia: la protección de teléfono
 * de leads manda y el celular del proyecto es un dato propio que se escribe a mano.
 *
 * El formulario se remonta (vía `key` en el padre) cada vez que se abre, así que
 * nunca arrastra lo de la vez anterior.
 */
export function NewProjectModal({
  open,
  onClose,
  onCreated,
  initialVehicle = null,
}: {
  open: boolean
  onClose: () => void
  /** Un vehículo del inventario ya elegido (la tarjeta de la ficha lo pasa). */
  initialVehicle?: VehiclePick
  /**
   * Con esto, quien abrió el modal decide adónde sigue (el cotizador sigue con el proyecto
   * recién creado). Sin esto, la hoja de pedidos se refresca, como siempre.
   */
  onCreated?: (projectId: string) => void
}) {
  return (
    <Modal open={open} onClose={onClose} title="Nuevo proyecto de repuestos">
      <NewProjectForm
        onClose={onClose}
        onCreated={onCreated}
        initialVehicle={initialVehicle}
      />
    </Modal>
  )
}

function NewProjectForm({
  onClose,
  onCreated,
  initialVehicle,
}: {
  onClose: () => void
  onCreated: ((projectId: string) => void) | undefined
  initialVehicle: VehiclePick
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [source, setSource] = useState<VehicleSource>('inventory')
  const [vehicle, setVehicle] = useState<VehiclePick>(initialVehicle)
  const [externalLabel, setExternalLabel] = useState('')
  const [externalVin, setExternalVin] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [lead, setLead] = useState<LeadPick | null>(null)
  const [error, setError] = useState<string | null>(null)

  const vehicleReady =
    source === 'inventory' ? vehicle != null : externalLabel.trim() !== ''
  const canSubmit = vehicleReady && clientName.trim() !== '' && !pending

  function handleLeadChange(next: LeadPick | null) {
    setLead(next)
    if (next && !clientName.trim()) {
      setClientName(next.name)
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit) {
      return
    }
    setError(null)
    startTransition(async () => {
      const res = await createPartProject({
        vehicleId: source === 'inventory' ? (vehicle?.id ?? null) : null,
        externalLabel: source === 'external' ? externalLabel : '',
        externalVin: source === 'external' ? externalVin : '',
        clientName,
        clientPhone,
        leadId: lead?.id ?? null,
      })
      if (res.error) {
        setError(res.error)
        return
      }
      toast.success('Proyecto creado.')
      onClose()
      if (onCreated && res.id) {
        onCreated(res.id)
      } else {
        router.refresh()
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field label="Vehículo">
        <SegmentedControl
          options={SOURCE_OPTIONS}
          value={source}
          onChange={(v) => setSource(v as VehicleSource)}
          ariaLabel="Origen del vehículo"
          disabled={pending}
        />
      </Field>

      {source === 'inventory' ? (
        <Field
          label="Vehículo del inventario *"
          hint="Se copian su nombre y su VIN al proyecto; si después deja de estar disponible, el proyecto los conserva."
        >
          <VehicleCombobox
            value={vehicle}
            onChange={setVehicle}
            placeholder="Elegir vehículo…"
          />
        </Field>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Etiqueta del vehículo *">
            <input
              value={externalLabel}
              onChange={(e) => setExternalLabel(e.target.value)}
              maxLength={200}
              placeholder="Marca, modelo, año"
              aria-label="Etiqueta del vehículo"
              className="input"
              disabled={pending}
            />
          </Field>
          <Field label="VIN">
            <input
              value={externalVin}
              onChange={(e) => setExternalVin(e.target.value)}
              maxLength={200}
              placeholder="Opcional"
              aria-label="VIN"
              className="input font-mono"
              disabled={pending}
            />
          </Field>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nombre del cliente *">
          <input
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            maxLength={200}
            aria-label="Nombre del cliente"
            className="input"
            disabled={pending}
          />
        </Field>
        <Field label="Teléfono del cliente">
          <input
            value={clientPhone}
            onChange={(e) => setClientPhone(e.target.value)}
            maxLength={200}
            inputMode="tel"
            placeholder="Opcional"
            aria-label="Teléfono del cliente"
            className="input"
            disabled={pending}
          />
        </Field>
      </div>

      <Field
        label="Lead del CRM"
        hint="Opcional. Sólo ves los leads a los que tenés acceso."
      >
        <LeadCombobox value={lead} onChange={handleLeadChange} />
      </Field>

      {error && (
        <p
          role="alert"
          className="m-0 rounded-lg border border-(--color-rust) bg-(--color-rust-soft) px-3 py-2 text-[12.5px] text-(--color-rust-ink)"
        >
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={!canSubmit}
          className="btn btn-copper btn-sm"
        >
          {pending && <Loader2 size={13} className="animate-spin" />}
          Crear proyecto
        </button>
      </div>
    </form>
  )
}
