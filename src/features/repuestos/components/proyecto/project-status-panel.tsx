import type { ProjectStatus } from '../../lib/project-status'

/**
 * El estado del proyecto, **derivado** de sus repuestos (§6.8): cuántos hay en
 * cada fase, cuál es la fase más atrasada entre los que no terminaron,
 * «Completo» cuando todos están en una fase final y «Cerrado» cuando se archivó.
 * El proyecto no tiene flujo propio: esto nunca contradice a sus repuestos.
 * Presentacional.
 */
export function ProjectStatusPanel({
  status,
  stockCount = 0,
}: {
  status: ProjectStatus
  /** Repuestos en stock (B8): no cuentan en el estado, pero se dicen. */
  stockCount?: number
}) {
  return (
    <section
      aria-label="Estado del proyecto"
      className="card flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-[13px]"
    >
      {status.total === 0 ? (
        <span className="text-(--color-ink-soft)">Sin repuestos todavía.</span>
      ) : (
        <ul className="m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-1 p-0">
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

      {stockCount > 0 && (
        <span
          data-stock-count={stockCount}
          className="text-(--color-ink-soft)"
          title="Un repuesto en stock sale del trabajo del proyecto: no cuenta en las fases ni en «Completo»"
        >
          <span className="tabular font-semibold">{stockCount}</span> en stock
        </span>
      )}

      {status.mostBehind && (
        <span className="text-(--color-ink-soft)">
          Fase más atrasada:{' '}
          <span className="font-medium text-(--color-ink)">
            {status.mostBehind.name}
          </span>
        </span>
      )}

      <span className="ml-auto flex items-center gap-2">
        {status.complete && <span className="badge badge-pine">Completo</span>}
        {status.closed && <span className="badge">Cerrado</span>}
      </span>
    </section>
  )
}
