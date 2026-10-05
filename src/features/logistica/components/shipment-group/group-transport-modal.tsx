'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { parseDateOnly, serializeDateOnly } from '@/lib/dates'
import {
  withSavedOption,
  type FlowTransportOptions,
  type OfferOption,
} from '@/features/configuracion/lib/flow-transport'
import { saveShipmentGroupTransport } from '../../actions/shipment-group-actions'
import {
  buildGroupPatch,
  commonGroupTransport,
  describeGroupWritten,
  groupPatchDateError,
  initialGroupDraft,
  isEmptyGroupPatch,
  type CommonValue,
  type GroupTransportDraft,
  type GroupTransportDraftKey,
} from '../../lib/shipment-group-transport'
import type { ShipmentGroupTransport } from '../../types'

/**
 * «Editar transporte» de un embarque: naviera, puertos y fechas de **todos los vehículos en
 * curso**, todo o nada (`set_vehicle_shipment_transport`). Los selectores ofrecen la oferta de
 * transporte del flujo USA (`flow_transport_options('usa')`, cierra H7) más lo que los vehículos ya
 * tienen guardado. La referencia es la del embarque y el contenedor es de cada vehículo: no se
 * editan acá. Sólo la parte de adentro guarda estado y se monta al abrir.
 */
export function GroupTransportModal({
  open,
  onClose,
  reference,
  editableCount,
  lastUpdatedAt,
  transports,
  offer,
}: {
  open: boolean
  onClose: () => void
  reference: string
  editableCount: number
  lastUpdatedAt: string | null
  /** El transporte de los vehículos en curso: los que se escriben. */
  transports: ShipmentGroupTransport[]
  offer: FlowTransportOptions | null
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Transporte del embarque ${reference}`}
      subtitle="Se aplica a todos los vehículos en curso del embarque."
    >
      <TransportForm
        reference={reference}
        editableCount={editableCount}
        lastUpdatedAt={lastUpdatedAt}
        transports={transports}
        offer={offer}
        onClose={onClose}
      />
    </Modal>
  )
}

/** «Varía»: los vehículos difieren y la persona todavía no tocó el campo. */
function isMixed(common: CommonValue, touched: boolean): boolean {
  return common.kind === 'mixed' && !touched
}

/** Las opciones de un selector: la oferta de hoy más lo que los vehículos ya tienen guardado. */
function optionsWithSaved(
  offered: readonly OfferOption[],
  transports: readonly ShipmentGroupTransport[],
  pick: (t: ShipmentGroupTransport) => OfferOption | null,
): OfferOption[] {
  let options = [...offered]
  for (const t of transports) {
    options = withSavedOption(options, pick(t))
  }
  return options
}

function TransportForm({
  reference,
  editableCount,
  lastUpdatedAt,
  transports,
  offer,
  onClose,
}: {
  reference: string
  editableCount: number
  lastUpdatedAt: string | null
  transports: ShipmentGroupTransport[]
  offer: FlowTransportOptions | null
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const common = useMemo(() => commonGroupTransport(transports), [transports])
  const [draft, setDraft] = useState<GroupTransportDraft>(() =>
    initialGroupDraft(common),
  )
  const [touched, setTouched] = useState<ReadonlySet<GroupTransportDraftKey>>(
    () => new Set(),
  )

  const carriers = optionsWithSaved(offer?.carriers ?? [], transports, (t) =>
    t.carrierId ? { id: t.carrierId, name: t.carrierName ?? 'Naviera' } : null,
  )
  const origins = optionsWithSaved(offer?.originPorts ?? [], transports, (t) =>
    t.originPortId
      ? { id: t.originPortId, name: t.originPortName ?? 'Puerto' }
      : null,
  )
  const destinations = optionsWithSaved(
    offer?.destinationPorts ?? [],
    transports,
    (t) =>
      t.destinationPortId
        ? { id: t.destinationPortId, name: t.destinationPortName ?? 'Puerto' }
        : null,
  )

  const patch = buildGroupPatch(draft, touched)
  const dateError = groupPatchDateError(patch)
  const canSave = !pending && !isEmptyGroupPatch(patch) && dateError == null

  function set(key: GroupTransportDraftKey, value: string) {
    setDraft((prev) => ({ ...prev, [key]: value }))
    setTouched((prev) => new Set(prev).add(key))
  }

  function submit() {
    if (!canSave) {
      return
    }
    if (lastUpdatedAt == null) {
      toast.error('Este embarque no tiene vehículos en curso que editar.')
      return
    }
    startTransition(async () => {
      const res = await saveShipmentGroupTransport({
        reference,
        patch,
        expectedUpdatedAt: lastUpdatedAt,
      })
      if ('error' in res) {
        toastError(res.error)
        if (res.conflict) {
          // Alguien lo cambió: lo que se ve ya no es lo que hay. Se cierra y se vuelve a leer.
          onClose()
          router.refresh()
        }
        return
      }
      toast.success(describeGroupWritten(res.written))
      onClose()
      router.refresh()
    })
  }

  return (
    <form
      aria-label={`Editar el transporte del embarque ${reference}`}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      className="space-y-3"
    >
      <p className="m-0 text-[12.5px] text-(--color-ink-soft)">
        Cambia{' '}
        {editableCount === 1 ? '1 vehículo' : `los ${editableCount} vehículos`}{' '}
        en curso. Sólo se guarda lo que toques; donde los vehículos difieren, el
        campo dice «Varía» y se queda como está. Si la fase de algún vehículo
        pide un dato, no se puede dejarlo vacío: el cambio entero se rechaza y
        dice cuál lo pide.
      </p>

      <Field
        label="Naviera"
        hint={
          offer && !offer.hasMarkedCategory
            ? 'Marcá qué categoría son las navieras en Contactos.'
            : undefined
        }
      >
        <OptionSelect
          name="carrier"
          value={draft.carrierId}
          common={common.carrierId}
          touched={touched.has('carrierId')}
          options={carriers}
          disabled={pending}
          onChange={(v) => set('carrierId', v)}
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Puerto de origen">
          <OptionSelect
            name="origin_port"
            value={draft.originPortId}
            common={common.originPortId}
            touched={touched.has('originPortId')}
            options={origins}
            disabled={pending}
            onChange={(v) => set('originPortId', v)}
          />
        </Field>
        <Field label="Puerto de destino">
          <OptionSelect
            name="destination_port"
            value={draft.destinationPortId}
            common={common.destinationPortId}
            touched={touched.has('destinationPortId')}
            options={destinations}
            disabled={pending}
            onChange={(v) => set('destinationPortId', v)}
          />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Fecha de salida">
          <DateTimePicker
            mode="date"
            value={parseDateOnly(draft.departedAt)}
            onChange={(d) => set('departedAt', d ? serializeDateOnly(d) : '')}
            disabled={pending}
            placeholder={
              isMixed(common.departedAt, touched.has('departedAt'))
                ? 'Varía'
                : 'Sin fecha'
            }
          />
        </Field>
        <Field label="Llegada estimada">
          <DateTimePicker
            mode="date"
            value={parseDateOnly(draft.eta)}
            onChange={(d) => set('eta', d ? serializeDateOnly(d) : '')}
            disabled={pending}
            placeholder={
              isMixed(common.eta, touched.has('eta')) ? 'Varía' : 'Sin fecha'
            }
          />
        </Field>
      </div>

      {dateError && (
        <p role="alert" className="m-0 text-[12.5px] text-(--color-rust-ink)">
          {dateError}
        </p>
      )}

      <div className="flex gap-2 border-t border-(--color-line) pt-3">
        <button
          type="submit"
          disabled={!canSave}
          className="btn btn-copper btn-sm"
        >
          {pending && <Loader2 size={14} className="animate-spin" />} Guardar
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

/**
 * Un `<select>` de la oferta. «Varía» es el valor de partida cuando los vehículos difieren: no es
 * una opción que se pueda volver a elegir, y mientras no se toque el campo no viaja.
 */
function OptionSelect({
  name,
  value,
  common,
  touched,
  options,
  disabled,
  onChange,
}: {
  name: string
  value: string
  common: CommonValue
  touched: boolean
  options: OfferOption[]
  disabled: boolean
  onChange: (value: string) => void
}) {
  const mixedUntouched = isMixed(common, touched)
  return (
    <select
      name={name}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      className="select"
    >
      <option value="">{mixedUntouched ? 'Varía' : 'Sin especificar'}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  )
}
