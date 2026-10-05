import Link from 'next/link'
import { ArrowRight, FileStack, Lock, Ship } from 'lucide-react'
import { Card, StatePill } from '@/components/ui/ui'
import { DocumentsProgressMeter } from '@/components/ui/documents-progress-meter'
import { fmtDate } from '@/lib/dates'
import { belongsToLinks } from '../../lib/belongs-to'
import { formatDaysInState } from '../../lib/days-in-state'
import type { WhereIsItAnswer } from '../../queries/where-is-it'

/**
 * La respuesta de «¿Dónde está?»: dónde está el vehículo, desde cuándo, a qué
 * embarque o DUI pertenece y qué lo frena.
 *
 * **Alcance acotado de §B.3, declarado.** El prototipo pone además un párrafo
 * armado para copiar y pegarle al cliente, su botón `Copiar` y el recorrido
 * horizontal de 12 pasos. Eso queda fuera de G0: el párrafo es una plantilla
 * que tiene que sostener por código la promesa «sin montos ni datos internos»
 * —o sea, una función pura con su test—, y el recorrido comparte pieza con la
 * pantalla del vehículo (G5). Lo que sí entra es la respuesta, que es para lo
 * que alguien abre esta pantalla.
 *
 * Nada de lo que se muestra acá es un cálculo nuevo: la fase, los días, el
 * «pertenece a» y el motivo de bloqueo vienen ya resueltos de la misma query
 * que alimenta La cadena, así que las dos pantallas no pueden contradecirse.
 */
export function WhereIsItResultCard({ answer }: { answer: WhereIsItAnswer }) {
  const { vehicle, phase, eta } = answer
  const belongsTo = belongsToLinks({
    shipmentReference: vehicle.shipmentReference,
    declarationId: vehicle.activeDeclarationId,
    declarationNumber: vehicle.activeDeclarationNumber,
  })

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-(--color-line) px-5 py-4">
        <h2 className="text-lg font-semibold">{vehicle.name}</h2>
        <p className="tabular mt-0.5 text-sm text-(--color-ink-faint)">
          {vehicle.lot}
          {vehicle.vin ? ` · VIN ${vehicle.vin}` : ''}
        </p>
      </div>

      <dl className="divide-y divide-(--color-line)">
        <Row label="Dónde está">
          <div className="flex flex-wrap items-center gap-2">
            <StatePill name={phase?.name ?? null} color={phase?.color} />
            <span className="text-sm text-(--color-ink-soft)">
              {formatDaysInState(vehicle.daysInState).toLowerCase()}
            </span>
          </div>
        </Row>

        <Row label="Pertenece a">
          {belongsTo.shipment || belongsTo.declaration ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {belongsTo.shipment ? (
                <span className="tabular inline-flex items-center gap-1.5 text-sm">
                  <Ship size={14} className="text-(--color-copper)" />
                  <Link
                    href={belongsTo.shipment.href}
                    className="font-medium text-(--color-copper-ink) hover:underline"
                  >
                    {belongsTo.shipment.label}
                  </Link>
                  {eta ? (
                    <span className="text-(--color-ink-faint)">
                      · llega el {fmtDate(eta)}
                    </span>
                  ) : null}
                </span>
              ) : null}
              {belongsTo.declaration ? (
                <span className="tabular inline-flex items-center gap-1.5 text-sm">
                  <FileStack size={14} className="text-(--color-copper)" />
                  <Link
                    href={belongsTo.declaration.href}
                    className="font-medium text-(--color-copper-ink) hover:underline"
                  >
                    {belongsTo.declaration.label}
                  </Link>
                </span>
              ) : null}
            </div>
          ) : (
            <span className="text-sm text-(--color-ink-faint)">
              Todavía no está en ningún embarque ni declaración.
            </span>
          )}
        </Row>

        <Row label="Documentación">
          <DocumentsProgressMeter
            variant="header"
            approved={vehicle.docsProgress.approved}
            expected={vehicle.docsProgress.expected}
            emptyLabel="Su fase no pide documentos todavía"
          />
        </Row>

        <Row label="Qué sigue">
          {/* Tres finales distintos, y ninguno es silencio: bloqueado dice QUÉ
              falta, sin destino dice que terminó, y el caso normal nombra la
              fase que viene. */}
          {vehicle.nextBlockedReason ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-(--color-rust-ink)">
              <Lock size={13} className="shrink-0" />
              {vehicle.nextBlockedReason}
            </span>
          ) : vehicle.nextState ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-(--color-pine-ink)">
              Pasa a {vehicle.nextState.name}
              <ArrowRight size={13} className="shrink-0" />
            </span>
          ) : (
            <span className="text-sm text-(--color-ink-faint)">
              Fin de la cadena.
            </span>
          )}
        </Row>
      </dl>

      <div className="flex justify-end border-t border-(--color-line) bg-(--color-paper-soft) px-5 py-3">
        <Link
          href={`/logistica/vehiculo/${vehicle.id}`}
          className="btn btn-copper btn-sm"
        >
          Abrir el vehículo
        </Link>
      </div>
    </Card>
  )
}

function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-1 px-5 py-3.5 sm:grid-cols-[9rem_1fr] sm:items-center sm:gap-4">
      <dt className="text-xs font-semibold tracking-[0.06em] text-(--color-ink-faint) uppercase">
        {label}
      </dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}
