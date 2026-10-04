import Link from 'next/link'
import { describeArrival } from '../../lib/vehicle-arrival'
import type { VehiclePartsProject } from '../../queries/vehicle-parts-card'

/**
 * El resumen de un proyecto de repuestos dentro de la ficha de su vehículo o de su unidad
 * (B12; C6 para la unidad): el estado **derivado** (§6.8), las fases con repuestos, el stock, la fase
 * más atrasada, la llegada y el enlace al proyecto. **Ningún costo.** Lo comparten
 * `VehiclePartsCardBody` (USA) y `UnitPartsCardBody` (China): lo único que cambia es a qué dice que
 * llegó («Vehículo» / «Unidad») y adónde enlaza.
 */
export function PartsProjectSummary({
  project,
  arrivalSubject,
  projectHref,
}: {
  project: VehiclePartsProject
  /** De quién es la llegada que se dice: «Vehículo: Llegó 09/03/2026» o «Unidad: …». */
  arrivalSubject: 'Vehículo' | 'Unidad'
  /** El enlace al proyecto, ya con su `returnTo`. */
  projectHref: string
}) {
  const { status, arrival } = project
  const arrivalText = arrival ? describeArrival(arrival) : null

  return (
    <div className="space-y-3 text-sm" data-parts-card="project">
      <div className="flex flex-wrap items-center gap-2">
        {status.closed && (
          <span className="badge" data-parts-closed>
            Cerrado
          </span>
        )}
        {status.complete && <span className="badge badge-pine">Completo</span>}
      </div>

      {status.total === 0 ? (
        <p className="m-0 text-(--color-ink-soft)">
          Sin repuestos cargados todavía.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
          {status.counts.map((phase) => (
            <li
              key={phase.id}
              data-phase-count={phase.name}
              className="flex items-center gap-1.5"
            >
              <span
                aria-hidden
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ background: phase.color }}
              />
              <span className="tabular font-semibold">{phase.count}</span>
              <span className="text-(--color-ink-soft)">{phase.name}</span>
            </li>
          ))}
        </ul>
      )}

      {project.truncated && (
        <p className="m-0 text-xs text-(--color-ink-faint)">
          Hay más repuestos de los que se pueden contar de una vez: los números
          son parciales.
        </p>
      )}

      {project.stockCount > 0 && (
        <p className="m-0 text-(--color-ink-soft)">
          <span className="tabular font-semibold">{project.stockCount}</span> en
          stock
        </p>
      )}

      {status.mostBehind && (
        <p className="m-0 text-(--color-ink-soft)">
          Fase más atrasada:{' '}
          <span className="font-medium text-(--color-ink)">
            {status.mostBehind.name}
          </span>
        </p>
      )}

      {arrivalText && (
        <p className="m-0 text-(--color-ink-soft)" data-parts-arrival>
          {arrivalSubject}: {arrivalText.label}
          {arrivalText.etaLabel ? ` · ${arrivalText.etaLabel}` : ''}
        </p>
      )}

      <Link
        href={projectHref}
        className="btn btn-ghost btn-sm min-h-11 sm:min-h-0"
      >
        Ver proyecto
      </Link>
    </div>
  )
}
