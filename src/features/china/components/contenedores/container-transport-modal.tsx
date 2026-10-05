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
import { saveChinaContainerTransport } from '../../actions/container-actions'
import {
  buildContainerPatch,
  commonTransport,
  describeWritten,
  initialDraft,
  isEmptyPatch,
  patchDateError,
  type CommonValue,
  type ContainerTransportDraft,
  type ContainerTransportDraftKey,
} from '../../lib/container-transport'
import type { ContainerGroup, UnitTransport } from '../../types'

/**
 * El modal de «Editar transporte» de un contenedor: naviera, puertos, referencia y fechas de
 * **todas las unidades en curso**. Sólo la parte de adentro guarda estado, y se monta al abrir:
 * cada apertura empieza de cero con lo que las unidades tienen hoy.
 */
export function ContainerTransportModal({
  open,
  onClose,
  group,
  offer,
}: {
  open: boolean
  onClose: () => void
  group: ContainerGroup
  offer: FlowTransportOptions | null
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Transporte del contenedor ${group.container}`}
      subtitle="Se aplica a todas las unidades en curso del contenedor."
    >
      <TransportForm group={group} offer={offer} onClose={onClose} />
    </Modal>
  )
}

/** «Varía»: las unidades difieren y la persona todavía no tocó el campo. */
function isMixed(common: CommonValue, touched: boolean): boolean {
  return common.kind === 'mixed' && !touched
}

/** Las opciones de un selector: la oferta de hoy más lo que las unidades ya tienen guardado. */
function optionsWithSaved(
  offered: readonly OfferOption[],
  transports: readonly UnitTransport[],
  pick: (t: UnitTransport) => OfferOption | null,
): OfferOption[] {
  let options = [...offered]
  for (const t of transports) {
    options = withSavedOption(options, pick(t))
  }
  return options
}

function TransportForm({
  group,
  offer,
  onClose,
}: {
  group: ContainerGroup
  offer: FlowTransportOptions | null
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const common = useMemo(
    () => commonTransport(group.editableTransports),
    [group.editableTransports],
  )
  const [draft, setDraft] = useState<ContainerTransportDraft>(() =>
    initialDraft(common),
  )
  const [touched, setTouched] = useState<
    ReadonlySet<ContainerTransportDraftKey>
  >(() => new Set())

  const transports = group.editableTransports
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

  const patch = buildContainerPatch(draft, touched)
  const dateError = patchDateError(patch)
  const canSave = !pending && !isEmptyPatch(patch) && dateError == null

  function set(key: ContainerTransportDraftKey, value: string) {
    setDraft((prev) => ({ ...prev, [key]: value }))
    setTouched((prev) => new Set(prev).add(key))
  }

  function submit() {
    if (!canSave) {
      return
    }
    if (group.lastUpdatedAt == null) {
      toast.error('Este contenedor no tiene unidades en curso que editar.')
      return
    }
    startTransition(async () => {
      const res = await saveChinaContainerTransport({
        container: group.container,
        patch,
        expectedUpdatedAt: group.lastUpdatedAt as string,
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
      toast.success(describeWritten(res.written))
      onClose()
      router.refresh()
    })
  }

  return (
    <form
      aria-label={`Editar el transporte del contenedor ${group.container}`}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      className="space-y-3"
    >
      <p className="m-0 text-[12.5px] text-(--color-ink-soft)">
        Cambia{' '}
        {group.editableCount === 1
          ? '1 unidad'
          : `las ${group.editableCount} unidades`}{' '}
        en curso. Sólo se guarda lo que toques; donde las unidades difieren, el
        campo dice «Varía» y se queda como está. Si la fase de alguna unidad
        pide un dato, no se puede dejarlo vacío: el cambio entero se rechaza y
        dice cuál unidad lo pide.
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

      <Field label="Referencia (booking / BL)">
        <input
          name="booking_reference"
          value={draft.booking}
          onChange={(e) => set('booking', e.target.value)}
          maxLength={200}
          disabled={pending}
          placeholder={
            isMixed(common.booking, touched.has('booking')) ? 'Varía' : ''
          }
          className="input"
        />
      </Field>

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
 * Un `<select>` de la oferta. «Varía» es el valor de partida cuando las unidades difieren: no es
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
