'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Lock, Pencil, Ship } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { fmtDate } from '@/lib/dates'
import type { ContactOption } from '@/features/contactos/lib/contact-category-purpose'
import {
  containerWindowHintFor,
  type ContainerWindow,
} from '@/lib/container-window'
import type { PhaseLock } from '@/lib/phase-lock'
import type { VehicleTransport } from '@/types/database'
import type { ActionResult } from '../types'
import type { FlowTransportOptions } from '@/features/configuracion/lib/flow-transport'
import type { PortOption } from '../queries/vehicle-transport'
import { VehicleTransportFormModal } from './vehicle-transport-form-modal'

function Row({
  label,
  value,
}: {
  label: string
  value: string | null
}): React.ReactNode {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-(--color-ink-faint)">{label}</span>
      <span className="text-right font-medium">{value ?? '—'}</span>
    </div>
  )
}

export interface VehicleTransportCardProps {
  transport: VehicleTransport | null
  ports: PortOption[]
  carrier: ContactOption | null
  /** La oferta del flujo USA para los selectores; `null` sin permiso de editar. */
  offer: FlowTransportOptions | null
  /** Lo que la fase actual pide y no se puede vaciar (H2); `null` sin nada que avisar. */
  phaseLock?: PhaseLock | null
  /** Si la fase actual deja asignar contenedor y referencia (H9); `null` sin fase o sin permiso. */
  containerWindow?: ContainerWindow | null
  canWrite: boolean
  /** Ya atada al vehículo por la página (mismo patrón que `ExpensesPanel`). */
  onSave: (fd: FormData) => Promise<ActionResult>
}

/**
 * El contenido de la tarjeta «Transporte» (A4, docs/repuestos-y-flujos.md
 * §3.1/§10.3), SIN envoltorio propio: `VehicleTransportCard` la envuelve en
 * una `card` con su título para `/logistica/vehiculo/[id]`;
 * `/vehiculos/usa/[id]` la mete directo dentro de un `AccordionSection`
 * (mismo patrón que sus vecinos "Logística"/"Intereses"/…) — envolverla ahí
 * TAMBIÉN en una `card` con su propio título hubiera duplicado el título.
 *
 * `canWrite` es la ÚNICA bifurcación: sin ella no hay botón «Editar» ni
 * «Completar transporte» — de sólo lectura, como pide el criterio de A4.
 * `offer` llega `null` precisamente cuando `canWrite` es falso (la página no
 * pide esa RPC si no hace falta), así que el modal sólo se monta cuando sí puede
 * editar. `ports` son TODOS los puertos y sólo nombran lo guardado.
 *
 * **La marca de fase «Se puede asignar contenedor» (H9)**: con la fase actual del vehículo en
 * «no», el contenedor y la referencia (booking / BL) no se ponen, no se cambian ni se vacían
 * (la base lo rechaza). La tarjeta lo ANTICIPA con un aviso bajo esas dos filas, sólo a quien
 * puede editar —el único que va a intentar tocarlos—, y el modal las deja de sólo lectura. El
 * aviso se lee de `containerWindow` (la fila de la fase), no de una copia de la regla.
 */
export function VehicleTransportCardBody({
  transport,
  ports,
  carrier,
  offer,
  phaseLock,
  containerWindow,
  canWrite,
  onSave,
}: VehicleTransportCardProps) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const containerHint = canWrite
    ? containerWindowHintFor(containerWindow, true)
    : undefined

  function closeForm() {
    setEditing(false)
    router.refresh()
  }

  const originPort = transport?.origin_port_id
    ? (ports.find((p) => p.id === transport.origin_port_id)?.name ?? null)
    : null
  const destinationPort = transport?.destination_port_id
    ? (ports.find((p) => p.id === transport.destination_port_id)?.name ?? null)
    : null

  return (
    <>
      {canWrite && transport && (
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="btn btn-ghost btn-sm"
          >
            <Pencil size={14} /> Editar
          </button>
        </div>
      )}

      {transport ? (
        <div className="divide-y divide-(--color-line)">
          <Row label="Naviera" value={carrier?.name ?? null} />
          <Row label="Puerto de origen" value={originPort} />
          <Row label="Puerto de destino" value={destinationPort} />
          <Row label="Contenedor" value={transport.container_number} />
          <Row
            label="Referencia (booking / BL)"
            value={transport.booking_reference}
          />
          {containerHint && (
            <p className="flex items-start gap-1.5 py-1.5 text-xs text-(--color-ink-faint)">
              <Lock size={12} className="mt-0.5 shrink-0" />
              {containerHint}
            </p>
          )}
          <Row label="Fecha de salida" value={fmtDate(transport.departed_at)} />
          <Row label="Llegada estimada" value={fmtDate(transport.eta)} />
          <Row
            label="Llegada a Chile"
            value={fmtDate(transport.chile_arrived_at)}
          />
          <Row
            label="Llegada al chapista"
            value={fmtDate(transport.workshop_arrived_at)}
          />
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
                  'Todavía no se cargó la naviera, los puertos ni las fechas de este vehículo.',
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
        <VehicleTransportFormModal
          open={editing}
          onClose={closeForm}
          transport={transport}
          ports={ports}
          carrier={carrier}
          offer={offer}
          phaseLock={phaseLock ?? null}
          containerWindow={containerWindow ?? null}
          action={onSave}
        />
      )}
    </>
  )
}

/** `VehicleTransportCardBody` con su propio `card` + título, para pantallas
 *  que no envuelven sus bloques en un `AccordionSection` (`/logistica/vehiculo/[id]`). */
export function VehicleTransportCard(props: VehicleTransportCardProps) {
  return (
    <div className="card p-5" data-testid="transport-card">
      <h3 className="mb-3 flex items-center gap-2 font-semibold">
        <Ship size={16} className="text-(--color-copper-ink)" />
        Transporte
      </h3>
      <VehicleTransportCardBody {...props} />
    </div>
  )
}
