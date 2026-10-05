'use client'

import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Pencil, Ship } from 'lucide-react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { phaseLockHintFor, type PhaseLock } from '@/lib/phase-lock'
import {
  containerWindowHintFor,
  type ContainerWindow,
} from '@/lib/container-window'
import { EmptyState, Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { fmtDate, parseDateOnly } from '@/lib/dates'
import {
  withSavedOption,
  type FlowTransportOptions,
} from '@/features/configuracion/lib/flow-transport'
import { upsertChinaUnitTransport } from '../../actions/unit-actions'
import { hasTransportData } from '../../lib/unit-model'
import type { UnitTransport } from '../../types'

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-(--color-ink-faint)">{label}</span>
      <span className="text-right font-medium">{value ?? '—'}</span>
    </div>
  )
}

/** El input de un campo que la fase deja de sólo lectura: se ve, se envía igual, no se edita. */
const LOCKED_INPUT = 'input cursor-not-allowed opacity-70'

/**
 * El transporte de la unidad, **desplegado** (docs/flujos-por-origen.md §5.3: «la de la unidad China
 * nace desplegada»): naviera, puertos, contenedor, booking/BL y fechas. Es lo que las fases piden
 * (`unit.carrier`, `unit.container_number`…): cargarlo acá levanta el requisito en «Avanzar».
 *
 * Se edita con `china.unit.write`. Las opciones de cada `<select>` son lo que ofrece HOY el flujo
 * China (`offer`: su oferta, sin los puertos no disponibles ni las empresas privadas) MÁS lo guardado
 * en esta unidad si ya no está en esa oferta: si no se suma a mano, guardar sin tocar el campo lo
 * pisaría a `null` porque el navegador no puede seleccionar un `<option>` que no existe (§5.2). El
 * valor guardado se NOMBRA con lo que resolvió la query (`carrierName`, `originPortName`…).
 *
 * **H9: la fase actual decide si el contenedor y la referencia se pueden tocar** (`containerWindow`,
 * de la marca `allows_container_assignment` de la fase; la referencia desde el paso de Embarques,
 * como en USA). Con la marca apagada la base rechaza poner, cambiar o vaciar el contenedor o la
 * referencia (booking / BL) de la unidad, así que los dos campos quedan de SÓLO LECTURA con su valor
 * actual y el aviso con el nombre de la fase. Es `readOnly` y **no** `disabled` a propósito: un
 * campo deshabilitado no viaja en el `FormData` y `upsertChinaUnitTransport` convierte lo que falta
 * en `NULL`, o sea vaciaría justo lo que se quería conservar. Naviera, puertos, fechas y notas no se
 * gobiernan y siguen editables.
 */
export function UnitTransportCard({
  unitId,
  transport,
  offer,
  phaseLock = null,
  containerWindow = null,
  canWrite,
}: {
  unitId: string
  transport: UnitTransport
  /** La oferta del flujo China para los selectores; `null` sin permiso de editar. */
  offer: FlowTransportOptions | null
  /** Lo que la fase actual de la unidad pide y no se puede vaciar (H2); `null` sin nada que avisar. */
  phaseLock?: PhaseLock | null
  /** Si la fase actual deja asignar contenedor (H9); `null` = no se sabe o sin permiso: no se anticipa nada. */
  containerWindow?: ContainerWindow | null
  canWrite: boolean
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [pending, startTransition] = useTransition()
  const filled = hasTransportData(transport)
  const containerHintId = useId()
  // La referencia (booking / BL) también la gobierna la marca desde el paso de Embarques (decisión
  // del dueño posterior a H9): el aviso nombra las dos, como en USA.
  const containerHint = containerWindowHintFor(containerWindow, true)
  const containerLocked = containerHint !== undefined

  const originOptions = withSavedOption(
    offer?.originPorts ?? [],
    transport.originPortId
      ? {
          id: transport.originPortId,
          name: transport.originPortName ?? 'Puerto',
        }
      : null,
  )
  const destinationOptions = withSavedOption(
    offer?.destinationPorts ?? [],
    transport.destinationPortId
      ? {
          id: transport.destinationPortId,
          name: transport.destinationPortName ?? 'Puerto',
        }
      : null,
  )
  const carrierOptions = withSavedOption(
    offer?.carriers ?? [],
    transport.carrierId
      ? { id: transport.carrierId, name: transport.carrierName ?? 'Naviera' }
      : null,
  )

  // El aviso sale de los requisitos de la fase (`phaseLock`): sólo de un campo que hoy tiene valor.
  const lockHint = (key: string, value: string | null) =>
    phaseLockHintFor(phaseLock, key, Boolean(value?.trim()))

  function submit(fd: FormData) {
    startTransition(async () => {
      const res = await upsertChinaUnitTransport(unitId, fd)
      if ('error' in res) {
        toastError(res.error)
        return
      }
      toast.success('Transporte actualizado')
      setEditing(false)
      router.refresh()
    })
  }

  return (
    <section aria-label="Transporte de la unidad" className="card p-5">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="m-0 flex items-center gap-2 text-sm font-semibold text-(--color-ink)">
          <Ship size={16} className="text-(--color-copper-ink)" />
          Transporte
        </h2>
        {canWrite && filled && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="btn btn-ghost btn-sm ml-auto"
          >
            <Pencil size={14} /> Editar
          </button>
        )}
      </div>

      {filled ? (
        <div className="divide-y divide-(--color-line)">
          <Row label="Naviera" value={transport.carrierName} />
          <Row label="Puerto de origen" value={transport.originPortName} />
          <Row
            label="Puerto de destino"
            value={transport.destinationPortName}
          />
          <Row label="Contenedor" value={transport.container} />
          <Row label="Referencia (booking / BL)" value={transport.booking} />
          <Row label="Fecha de salida" value={fmtDate(transport.departedAt)} />
          <Row label="Llegada estimada" value={fmtDate(transport.eta)} />
          {transport.notes && (
            <div className="py-1.5 text-sm">
              <span className="text-(--color-ink-faint)">Notas</span>
              <p className="mt-1 whitespace-pre-wrap">{transport.notes}</p>
            </div>
          )}
        </div>
      ) : (
        <EmptyState
          icon={<Ship size={24} />}
          title="Sin datos de transporte cargados"
          {...(!canWrite
            ? {
                description:
                  'Todavía no se cargó la naviera, los puertos ni las fechas de esta unidad.',
              }
            : {})}
          {...(canWrite
            ? {
                action: (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="btn btn-copper btn-sm"
                  >
                    Completar transporte
                  </button>
                ),
              }
            : {})}
        />
      )}

      {canWrite && (
        <Modal
          open={editing}
          onClose={() => setEditing(false)}
          title="Transporte de la unidad"
        >
          <form action={submit} className="space-y-3">
            <Field
              label="Naviera"
              hint={
                [
                  offer && !offer.hasMarkedCategory
                    ? 'Marcá qué categoría son las navieras en Contactos.'
                    : undefined,
                  lockHint('unit.carrier', transport.carrierId),
                ]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
            >
              <select
                name="carrier_company_id"
                defaultValue={transport.carrierId ?? ''}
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
                hint={lockHint('unit.origin_port', transport.originPortId)}
              >
                <select
                  name="origin_port_id"
                  defaultValue={transport.originPortId ?? ''}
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
                  'unit.destination_port',
                  transport.destinationPortId,
                )}
              >
                <select
                  name="destination_port_id"
                  defaultValue={transport.destinationPortId ?? ''}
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
                    : lockHint('unit.container_number', transport.container)
                }
              >
                <input
                  name="container_number"
                  defaultValue={transport.container ?? ''}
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
                    : lockHint('unit.booking_reference', transport.booking)
                }
              >
                <input
                  name="booking_reference"
                  defaultValue={transport.booking ?? ''}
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
                hint={lockHint('unit.departed_at', transport.departedAt)}
              >
                <DateTimePicker
                  mode="date"
                  name="departed_at"
                  defaultValue={parseDateOnly(transport.departedAt)}
                />
              </Field>
              <Field
                label="Llegada estimada"
                hint={lockHint('unit.eta', transport.eta)}
              >
                <DateTimePicker
                  mode="date"
                  name="eta"
                  defaultValue={parseDateOnly(transport.eta)}
                />
              </Field>
            </div>

            <Field label="Notas">
              <textarea
                name="notes"
                rows={2}
                defaultValue={transport.notes ?? ''}
                className="input"
              />
            </Field>

            <div className="flex gap-2 border-t border-(--color-line) pt-3">
              <button
                type="submit"
                disabled={pending}
                className="btn btn-copper btn-sm"
              >
                {pending && <Loader2 size={14} className="animate-spin" />}{' '}
                Guardar
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  )
}
