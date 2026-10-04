import { ArrowRight, CirclePlus } from 'lucide-react'
import { fmtDateTime } from '@/lib/dates'
import type { ChinaHistoryEntry, ChinaState } from '../../types'

/**
 * El historial de la unidad: cada cambio de fase con su nota, lo más nuevo arriba (docs/flujos-por-origen.md
 * §2.1). La entrada de alta (sin fase de origen) dice «Entró a …». Presentacional, sin estado: las
 * fases se nombran con las que ya leyó la página.
 */
export function UnitHistoryList({
  entries,
  states,
}: {
  entries: readonly ChinaHistoryEntry[]
  states: readonly ChinaState[]
}) {
  const name = new Map(states.map((s) => [s.id, s.name]))

  return (
    <section aria-label="Historial de la unidad" className="card p-5">
      <h2 className="m-0 mb-3 text-sm font-semibold text-(--color-ink)">
        Historial
      </h2>
      {entries.length === 0 ? (
        <p className="m-0 text-[12.5px] text-(--color-ink-faint)">
          Todavía no hay movimientos.
        </p>
      ) : (
        <ol className="m-0 list-none space-y-3 p-0">
          {entries.map((e) => (
            <li key={e.id} data-history-entry className="flex gap-2.5">
              <span
                aria-hidden
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-(--color-paper-soft) text-(--color-ink-soft)"
              >
                {e.fromStateId ? (
                  <ArrowRight size={12} />
                ) : (
                  <CirclePlus size={12} />
                )}
              </span>
              <div className="min-w-0 flex-1 text-[13px]">
                <div className="flex flex-wrap items-baseline gap-x-2 text-(--color-ink)">
                  <span className="tabular text-[11.5px] text-(--color-ink-faint)">
                    {fmtDateTime(e.changedAt)}
                  </span>
                  <span className="font-medium">
                    {e.fromStateId
                      ? `${name.get(e.fromStateId) ?? 'Fase borrada'} → ${name.get(e.toStateId) ?? 'Fase borrada'}`
                      : `Entró a ${name.get(e.toStateId) ?? 'Fase borrada'}`}
                  </span>
                  {e.changedByName && (
                    <span className="text-[11.5px] text-(--color-ink-soft)">
                      {e.changedByName}
                    </span>
                  )}
                </div>
                {e.note && (
                  <p className="m-0 mt-0.5 whitespace-pre-wrap text-(--color-ink-soft)">
                    {e.note}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
