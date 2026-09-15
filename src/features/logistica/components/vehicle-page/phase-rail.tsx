import { ArrowRight, Check, CircleDot, Lock } from 'lucide-react'
import type { PhaseRailColumn, PhaseRailKey } from '../../lib/phase-rail'

const ICON: Record<PhaseRailKey, typeof Check> = {
  anterior: Check,
  actual: CircleDot,
  sigue: ArrowRight,
}

/** `sigue` cambia de ícono cuando frena, igual que el resto del módulo (el
 *  candado ya es la forma que distingue `bloqueado` en `LogisticsStepper`,
 *  no solo el color). */
function iconFor(col: PhaseRailColumn) {
  if (col.key === 'sigue' && col.blocked) {
    return Lock
  }
  return ICON[col.key]
}

/**
 * El riel de 3 fases de `1a`: anterior, actual, siguiente — nunca las doce.
 * El recorrido completo se mira en el cajón *Bitácora*
 * (`LogisticsStepper`, que esta pantalla sigue montando más abajo, sin
 * tocar); acá es solo el tramo que importa para decidir el próximo paso.
 *
 * Presentacional puro: recibe las columnas ya derivadas por
 * `buildPhaseRailColumns` (`lib/phase-rail.ts`) y solo las pinta. `sigue` se
 * pinta en rojo cuando el destino tiene requisitos bloqueantes pendientes
 * (`blocked`), igual criterio de color que el resto del módulo — nunca el
 * hue base como único color de texto, siempre su token `-ink`.
 */
export function PhaseRail({ columns }: { columns: PhaseRailColumn[] }) {
  if (columns.length === 0) {
    return null
  }

  return (
    <div className="grid gap-3 lg:grid-cols-3">
      {columns.map((col) => {
        const blocked = col.blocked
        const Icon = iconFor(col)
        const isActual = col.key === 'actual'

        return (
          <div
            key={col.key}
            className={`flex flex-col gap-2 rounded-xl border px-4 py-3.5 ${
              blocked
                ? 'border-(--color-rust-ink)/35 bg-(--color-rust-soft)'
                : isActual
                  ? 'border-(--color-copper)/45 bg-(--color-surface) shadow-(--shadow-theme-md)'
                  : col.key === 'sigue'
                    ? 'border-(--color-line) bg-(--color-paper-soft)'
                    : 'border-(--color-line) bg-(--color-surface)'
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                  blocked
                    ? 'border-(--color-rust-ink)/45 bg-(--color-surface) text-(--color-rust-ink)'
                    : isActual
                      ? 'border-(--color-copper) bg-(--color-copper) text-white'
                      : 'border-(--color-line-strong) bg-(--color-surface) text-(--color-ink-faint)'
                }`}
              >
                <Icon size={11} strokeWidth={2.5} aria-hidden />
              </span>
              <span
                className={`text-[10px] font-semibold tracking-[0.11em] uppercase ${
                  blocked
                    ? 'text-(--color-rust-ink)'
                    : isActual
                      ? 'text-(--color-copper-ink)'
                      : 'text-(--color-ink-faint)'
                }`}
              >
                {col.kicker}
              </span>
              {col.step != null && (
                <span className="tabular ml-auto shrink-0 text-[11px] text-(--color-ink-faint)">
                  paso {col.step} de {col.totalSteps}
                </span>
              )}
            </div>

            <span className="text-[14.5px] leading-tight font-semibold text-(--color-ink)">
              {col.state?.name ??
                (col.key === 'anterior'
                  ? 'Inicio de la cadena'
                  : 'Fin de la cadena')}
            </span>

            <span className="text-xs leading-relaxed text-(--color-ink-soft)">
              {col.meta}
            </span>
          </div>
        )
      })}
    </div>
  )
}
