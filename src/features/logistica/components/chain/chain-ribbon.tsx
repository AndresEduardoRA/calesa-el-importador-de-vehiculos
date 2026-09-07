import { Card } from '@/components/ui/ui'
import type { ChainRibbonPhase } from '../../lib/chain-groups'

/**
 * La cinta de la cabecera: las 12 fases de la cadena, en orden, con cuántos
 * vehículos hay en cada una y cuántos no pueden avanzar.
 *
 * **Muestra siempre las 12, con su cero** (§E.2). Es la decisión opuesta a la
 * del encabezado de grupo —que sí desaparece cuando no tiene filas— y no es
 * una incoherencia: acá el cero contesta «¿por dónde NO está pasando el
 * flujo?», que es información; allá contestaría nada, debajo de una tabla
 * vacía.
 *
 * El punto de color sale de `vehicle_states.color`, que G2 dejó editable. Es
 * el único uso que el README de logística permite para esos hues —punto de
 * identidad al lado de la etiqueta—: como paleta de gráfico no pasan el
 * validador (dos de ellos son indistinguibles incluso con visión normal), y
 * por eso el número y el nombre nunca dependen del color para leerse.
 */
export function ChainRibbon({
  phases,
  total,
  blocked,
}: {
  phases: ChainRibbonPhase[]
  total: number
  blocked: number
}) {
  return (
    <Card className="px-4 py-4 sm:px-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          La cadena, de la subasta al patio
        </span>
        <span className="h-px flex-1 bg-(--color-line)" />
        <span className="text-xs text-(--color-ink-faint)">
          <span className="tabular">{total}</span>{' '}
          {total === 1 ? 'vehículo' : 'vehículos'}
          {blocked > 0 ? (
            <>
              {' · '}
              <span className="font-medium text-(--color-rust-ink)">
                <span className="tabular">{blocked}</span> sin poder avanzar
              </span>
            </>
          ) : null}
        </span>
      </div>

      <ol className="flex items-start gap-0 overflow-x-auto">
        {phases.map((phase, i) => (
          <li
            key={phase.stateId}
            className="relative min-w-16 flex-1 pt-3.5"
            title={`${phase.name}: ${phase.count} ${phase.count === 1 ? 'vehículo' : 'vehículos'}${
              phase.blocked > 0 ? `, ${phase.blocked} sin poder avanzar` : ''
            }`}
          >
            {/* El riel no arranca antes del primer nodo. */}
            {i > 0 ? (
              <span className="absolute top-1 right-0 left-0 h-0.5 bg-(--color-line)" />
            ) : null}
            <span
              className="absolute top-0 left-1/2 -ml-[5px] h-2.5 w-2.5 rounded-full border-2 border-(--color-surface)"
              style={{ background: phase.color }}
            />
            <div className="px-1 text-center">
              <div
                className={`tabular text-[15px] leading-tight font-semibold ${
                  phase.blocked > 0
                    ? 'text-(--color-rust-ink)'
                    : 'text-(--color-ink)'
                }`}
              >
                {phase.count}
              </div>
              <div className="mt-1 text-[9.5px] leading-snug break-words text-(--color-ink-faint)">
                {phase.name}
              </div>
              {phase.blocked > 0 ? (
                <div className="mt-1 text-[9.5px] font-semibold text-(--color-rust-ink)">
                  {phase.blocked} trabado{phase.blocked === 1 ? '' : 's'}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  )
}
