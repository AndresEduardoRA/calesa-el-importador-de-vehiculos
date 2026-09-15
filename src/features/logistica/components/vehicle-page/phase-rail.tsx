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

/** El nombre de la fase, o el borde de la cadena cuando no hay estado. */
function phaseName(col: PhaseRailColumn): string {
  return (
    col.state?.name ??
    (col.key === 'anterior' ? 'Inicio de la cadena' : 'Fin de la cadena')
  )
}

/**
 * El punto con el ícono de estado. Va en un lugar distinto en cada armado
 * (fuera de la línea del kicker en teléfono, dentro en escritorio), así que se
 * declara una vez acá en vez de copiarse.
 *
 * Recibe el ícono **ya construido** y no el componente: derivar el componente
 * acá adentro es «crear un componente durante el render» y el lint del React
 * Compiler lo rechaza, con razón — el padre ya lo resuelve una sola vez por
 * columna y el mismo elemento se reusa en los dos armados.
 */
function RailDot({
  blocked,
  isActual,
  icon,
  className = '',
}: {
  blocked: boolean
  isActual: boolean
  icon: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${className} ${
        blocked
          ? 'border-(--color-rust-ink)/45 bg-(--color-surface) text-(--color-rust-ink)'
          : isActual
            ? 'border-(--color-copper) bg-(--color-copper) text-white'
            : 'border-(--color-line-strong) bg-(--color-surface) text-(--color-ink-faint)'
      }`}
    >
      {icon}
    </span>
  )
}

/**
 * El riel de 3 fases de `1a`: anterior, actual, siguiente — nunca las doce.
 * El recorrido completo se mira en el cajón *Bitácora*
 * (`LogisticsStepper`, que esta pantalla sigue montando más abajo, sin
 * tocar); acá es solo el tramo que importa para decidir el próximo paso.
 *
 * **Dos armados, uno por ancho** (traducción 1 de `2a`). En `≥lg` son tres
 * columnas y cada tarjeta lee kicker → nombre → meta, de arriba abajo. En
 * teléfono son tres **filas**: el punto a la izquierda, el nombre completo
 * arriba y el kicker + el paso + la meta debajo. No es solo el `grid` que se
 * apila —eso ya pasaba—: en una fila ancha el nombre es lo que se busca
 * primero, y el kicker («ANTES»/«AHORA»/«SIGUE») queda de rótulo porque el
 * orden vertical ya dice lo mismo. Ningún nombre se trunca en ninguno de los
 * dos: una fase como «Chapería finalizada / control de calidad» envuelve.
 *
 * Los dos armados se renderizan y uno se oculta por breakpoint, en vez de
 * reordenarse con clases: son anidamientos distintos (el punto está dentro de
 * la línea del kicker en escritorio y fuera en teléfono), y forzarlos al mismo
 * DOM pedía `display: contents` con `order`, más frágil que repetir tres nodos
 * presentacionales.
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
    <div className="grid gap-2 lg:grid-cols-3 lg:gap-3">
      {columns.map((col) => {
        const blocked = col.blocked
        const isActual = col.key === 'actual'
        const Icon = iconFor(col)
        const dotIcon = <Icon size={11} strokeWidth={2.5} aria-hidden />
        const tone = blocked
          ? 'border-(--color-rust-ink)/35 bg-(--color-rust-soft)'
          : isActual
            ? 'border-(--color-copper)/45 bg-(--color-surface) shadow-(--shadow-theme-md)'
            : col.key === 'sigue'
              ? 'border-(--color-line) bg-(--color-paper-soft)'
              : 'border-(--color-line) bg-(--color-surface)'
        const kickerTone = blocked
          ? 'text-(--color-rust-ink)'
          : isActual
            ? 'text-(--color-copper-ink)'
            : 'text-(--color-ink-faint)'

        return (
          <div
            key={col.key}
            className={`rounded-xl border px-3.5 py-2.5 lg:px-4 lg:py-3 ${tone}`}
          >
            {/* Teléfono: fila — punto · (nombre / kicker · paso · meta) */}
            <div className="flex items-start gap-2.5 lg:hidden">
              <RailDot
                blocked={blocked}
                isActual={isActual}
                icon={dotIcon}
                className="mt-0.5"
              />
              <div className="min-w-0 flex-1">
                <span className="block text-[14px] leading-snug font-semibold text-(--color-ink)">
                  {phaseName(col)}
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span
                    className={`text-[9.5px] font-semibold tracking-[0.12em] uppercase ${kickerTone}`}
                  >
                    {col.kicker}
                  </span>
                  {col.step != null && (
                    <span className="tabular text-[11px] text-(--color-ink-faint)">
                      paso {col.step} de {col.totalSteps}
                    </span>
                  )}
                  <span className="basis-full text-[11.5px] leading-relaxed text-(--color-ink-soft)">
                    {col.meta}
                  </span>
                </span>
              </div>
            </div>

            {/* Escritorio: columna — kicker · paso / nombre / meta */}
            <div className="hidden flex-col gap-1.5 lg:flex">
              <div className="flex items-center gap-2">
                <RailDot blocked={blocked} isActual={isActual} icon={dotIcon} />
                <span
                  className={`text-[10px] font-semibold tracking-[0.11em] uppercase ${kickerTone}`}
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
                {phaseName(col)}
              </span>

              <span className="text-xs leading-relaxed text-(--color-ink-soft)">
                {col.meta}
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
