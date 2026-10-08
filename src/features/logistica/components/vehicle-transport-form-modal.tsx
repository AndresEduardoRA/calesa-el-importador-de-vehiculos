'use client'

import { useId, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import {
  containerWindowHintFor,
  type ContainerWindow,
} from '@/lib/container-window'
import { phaseLockHintFor, type PhaseLock } from '@/lib/phase-lock'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { parseDateOnly } from '@/lib/dates'
import type { ContactOption } from '@/features/contactos/lib/contact-category-purpose'
import {
  withSavedOption,
  type FlowTransportOptions,
  type OfferOption,
} from '@/features/configuracion/lib/flow-transport'
import type { VehicleTransport } from '@/types/database'
import type { ActionResult } from '../types'
import type { PortOption } from '../queries/vehicle-transport'

/**
 * Las opciones de cada `<select>` son lo que ofrece HOY el flujo USA (`offer`:
 * su oferta, sin los puertos no disponibles ni las empresas privadas) MÁS lo
 * guardado en este vehículo si ya no está en esa oferta (se sacó de ella, el
 * puerto se deshabilitó, la naviera pasó a privada: §5.2): si no se suma a mano,
 * guardar sin tocar el campo lo pisaría a `null` porque el navegador no puede
 * seleccionar un `<option>` que no existe. El valor guardado se NOMBRA con
 * `ports` (todos) y con la naviera ya resuelta por su RPC.
 */
function savedPort(
  ports: readonly PortOption[],
  id: string | null | undefined,
): OfferOption | null {
  return (id ? ports.find((p) => p.id === id) : null) ?? null
}

/** El input de un campo que la fase deja de sólo lectura: se ve, se envía igual, no se edita. */
const LOCKED_INPUT = 'input cursor-not-allowed opacity-70'

export function VehicleTransportFormModal({
  open,
  onClose,
  transport,
  ports,
  carrier,
  offer,
  phaseLock = null,
  containerWindow = null,
  action,
}: {
  open: boolean
  onClose: () => void
  transport: VehicleTransport | null
  ports: PortOption[]
  carrier: ContactOption | null
  offer: FlowTransportOptions | null
  /** Lo que la fase actual del vehículo pide y no se puede vaciar (H2). */
  phaseLock?: PhaseLock | null
  /**
   * Si la fase actual deja asignar contenedor y referencia (H9). Con la marca apagada esos dos
   * campos quedan de SÓLO LECTURA —`readOnly`, no `disabled`: un campo deshabilitado no viaja en el
   * `FormData` y `upsertVehicleTransport` convertiría lo que falta en `NULL`, o sea vaciaría el
   * contenedor que se quería conservar—.
   */
  containerWindow?: ContainerWindow | null
  action: (fd: FormData) => Promise<ActionResult>
}) {
  const [saving, setSaving] = useState(false)
  const containerHintId = useId()
  const containerHint = containerWindowHintFor(containerWindow, true)
  const containerLocked = containerHint !== undefined
  const originOptions = withSavedOption(
    offer?.originPorts ?? [],
    savedPort(ports, transport?.origin_port_id),
  )
  const destinationOptions = withSavedOption(
    offer?.destinationPorts ?? [],
    savedPort(ports, transport?.destination_port_id),
  )
  const carrierOptions = withSavedOption(offer?.carriers ?? [], carrier)
  // El aviso sale de los requisitos de la fase (`phaseLock`): sólo de un campo que hoy tiene valor.
  const lockHint = (key: string, value: string | null | undefined) =>
    phaseLockHintFor(phaseLock, key, Boolean(value?.trim()))

  async function submit(fd: FormData) {
    setSaving(true)
    const res = await action(fd)
    setSaving(false)
    if (res.error) {
      toastError(res.error)
      return
    }
    toast.success('Transporte actualizado')
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Transporte del vehículo">
      <form action={submit} className="space-y-3">
        <Field
          label="Naviera"
          hint={
            [
              offer && !offer.hasMarkedCategory
                ? 'Marcá qué categoría son las navieras en Contactos.'
                : undefined,
              lockHint('transport.carrier', transport?.carrier_company_id),
            ]
              .filter(Boolean)
              .join(' ') || undefined
          }
        >
          <select
            name="carrier_company_id"
            defaultValue={transport?.carrier_company_id ?? ''}
            className="select"
          >
            <option value="">Sin especificar</option>
            {carrierOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Puerto de origen"
            hint={lockHint('transport.origin_port', transport?.origin_port_id)}
          >
            <select
              name="origin_port_id"
              defaultValue={transport?.origin_port_id ?? ''}
              className="select"
            >
              <option value="">Sin especificar</option>
              {originOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Puerto de destino"
            hint={lockHint(
              'transport.destination_port',
              transport?.destination_port_id,
            )}
          >
            <select
              name="destination_port_id"
              defaultValue={transport?.destination_port_id ?? ''}
              className="select"
            >
              <option value="">Sin especificar</option>
              {destinationOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Contenedor"
            hint={
              containerLocked
                ? undefined
                : lockHint(
                    'transport.container_number',
                    transport?.container_number,
                  )
            }
          >
            <input
              name="container_number"
              defaultValue={transport?.container_number ?? ''}
              className={containerLocked ? LOCKED_INPUT : 'input'}
              {...(containerLocked
                ? { readOnly: true, 'aria-describedby': containerHintId }
                : {})}
            />
          </Field>
          <Field
            label="Referencia (booking / BL)"
            hint={
              containerLocked
                ? undefined
                : lockHint(
                    'transport.booking_reference',
                    transport?.booking_reference,
                  )
            }
          >
            <input
              name="booking_reference"
              defaultValue={transport?.booking_reference ?? ''}
              className={containerLocked ? LOCKED_INPUT : 'input'}
              {...(containerLocked
                ? { readOnly: true, 'aria-describedby': containerHintId }
                : {})}
            />
          </Field>
          {containerHint && (
            <p
              id={containerHintId}
              className="text-xs text-(--color-ink-faint) sm:col-span-2"
            >
              {containerHint}
            </p>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Fecha de salida"
            hint={lockHint('transport.departed_at', transport?.departed_at)}
          >
            <DateTimePicker
              mode="date"
              name="departed_at"
              defaultValue={parseDateOnly(transport?.departed_at ?? null)}
            />
          </Field>
          <Field
            label="Llegada estimada"
            hint={lockHint('transport.eta', transport?.eta)}
          >
            <DateTimePicker
              mode="date"
              name="eta"
              defaultValue={parseDateOnly(transport?.eta ?? null)}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Llegada a Chile"
            hint={lockHint(
              'transport.chile_arrived_at',
              transport?.chile_arrived_at,
            )}
          >
            <DateTimePicker
              mode="date"
              name="chile_arrived_at"
              defaultValue={parseDateOnly(transport?.chile_arrived_at ?? null)}
            />
          </Field>
          <Field
            label="Llegada al chapista"
            hint={lockHint(
              'transport.workshop_arrived_at',
              transport?.workshop_arrived_at,
            )}
          >
            <DateTimePicker
              mode="date"
              name="workshop_arrived_at"
              defaultValue={parseDateOnly(
                transport?.workshop_arrived_at ?? null,
              )}
            />
          </Field>
        </div>

        <Field label="Notas">
          <textarea
            name="notes"
            rows={2}
            defaultValue={transport?.notes ?? ''}
            className="input"
          />
        </Field>

        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="submit"
            disabled={saving}
            className="btn btn-copper btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />} Guardar
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  )
}
