import Link from 'next/link'
import { ExternalLink, Phone, User } from 'lucide-react'
import type { ProjectDetail } from '../../types'
import { ProjectActionsBar } from './project-actions-bar'

/** ¿La foto copiada al proyecto ya no dice lo mismo que el vehículo vivo? */
function snapshotIsStale(detail: ProjectDetail): boolean {
  const { vehicle, snapshot } = detail
  if (vehicle.mode !== 'live') {
    return false
  }
  return (
    snapshot.label !== `${vehicle.label} · ${vehicle.lot}` ||
    (snapshot.vin ?? null) !== (vehicle.vin ?? null)
  )
}

/**
 * La cabecera del detalle de un proyecto: el vehículo, el cliente y las acciones.
 *
 *  · **Vehículo vinculado**: sus datos de hoy mientras se puedan leer (por la RLS
 *    de quien mira); si está en la papelera o se purgó, la foto copiada al
 *    proyecto con «Vehículo no disponible». **Externo**: la etiqueta y el VIN son
 *    el dato.
 *  · **Cliente**: sus datos propios (nombre, celular), y el **lead** vinculado
 *    sólo si quien mira lo ve (la RLS de leads manda): si no, no se enlaza ni se
 *    nombra.
 *
 * Server Component: sólo las acciones (`ProjectActionsBar`) son de cliente.
 */
export function ProjectHeader({
  detail,
  canEdit,
}: {
  detail: ProjectDetail
  canEdit: boolean
}) {
  const { vehicle } = detail
  const closed = detail.closedAt != null
  const isLooseSale = detail.kind === 'loose_sale'

  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="kicker mb-2">
            {isLooseSale
              ? 'Venta suelta de repuestos'
              : 'Proyecto de repuestos'}
          </p>
          <h1 className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl leading-tight font-bold">
            <span className="min-w-0 break-words">{vehicle.label}</span>
            {closed && <span className="badge">Cerrado</span>}
            {vehicle.mode === 'unavailable' && (
              <span
                className="badge"
                title="Los datos son los que se copiaron al crear el proyecto"
              >
                Vehículo no disponible
              </span>
            )}
          </h1>

          <p className="m-0 mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-(--color-ink-soft)">
            {vehicle.lot && <span className="tabular">Lote {vehicle.lot}</span>}
            {vehicle.vin && (
              <span className="font-mono text-[12px]">{vehicle.vin}</span>
            )}
            {vehicle.mode === 'live' && detail.vehicleId && (
              <Link
                href={`/vehiculos/usa/${detail.vehicleId}`}
                className="inline-flex items-center gap-1 hover:text-(--color-copper)"
              >
                Ver el vehículo <ExternalLink size={12} aria-hidden />
              </Link>
            )}
            {vehicle.mode === 'china' && (
              <>
                <span className="text-(--color-ink-faint)">Unidad China</span>
                {detail.chinaUnitId && detail.canOpenChinaUnit && (
                  <Link
                    href={`/china/unidades/${detail.chinaUnitId}`}
                    className="inline-flex items-center gap-1 hover:text-(--color-copper)"
                  >
                    Ver la unidad <ExternalLink size={12} aria-hidden />
                  </Link>
                )}
              </>
            )}
            {vehicle.mode === 'external' && (
              <span className="text-(--color-ink-faint)">
                Vehículo externo (no está en el inventario)
              </span>
            )}
            {isLooseSale && (
              <span className="text-(--color-ink-faint)">
                Sin vehículo: repuestos que salieron del stock y se vendieron a
                esta persona.
              </span>
            )}
          </p>
          {snapshotIsStale(detail) && (
            <p className="m-0 mt-1 text-[12px] text-(--color-ink-faint)">
              Los datos copiados al proyecto («{detail.snapshot.label}») ya no
              coinciden con los del vehículo: se ven los de hoy.
            </p>
          )}
        </div>

        {canEdit && (
          <ProjectActionsBar
            projectId={detail.id}
            closed={closed}
            hasLinkedVehicle={detail.vehicleId != null}
            vehicleReadable={vehicle.mode === 'live'}
          />
        )}
      </div>

      <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
        <span className="flex items-center gap-1.5 text-(--color-ink)">
          <User size={13} aria-hidden className="text-(--color-ink-faint)" />
          <span data-testid="client-name">{detail.clientName}</span>
        </span>
        {detail.clientPhone && (
          <span className="tabular flex items-center gap-1.5 text-(--color-ink-soft)">
            <Phone size={13} aria-hidden className="text-(--color-ink-faint)" />
            {detail.clientPhone}
          </span>
        )}
        {detail.lead ? (
          <Link
            href={`/leads/${detail.lead.id}`}
            className="inline-flex items-center gap-1 text-(--color-ink-soft) hover:text-(--color-copper)"
          >
            Lead: {detail.lead.name} <ExternalLink size={12} aria-hidden />
          </Link>
        ) : detail.hasLinkedLead ? (
          <span className="text-(--color-ink-faint)">
            Tiene un lead vinculado que no tenés acceso a ver.
          </span>
        ) : null}
      </p>

      {detail.notes && (
        <p className="m-0 max-w-3xl text-[13px] whitespace-pre-wrap text-(--color-ink-soft)">
          {detail.notes}
        </p>
      )}
    </header>
  )
}
