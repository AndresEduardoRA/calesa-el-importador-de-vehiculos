import { Check, Info, Lock } from 'lucide-react'
import { StateChanger } from '@/features/vehiculos/components/state-changer'
import type { VehicleState } from '@/types/database'
import type { DecisionCardData } from '../../lib/decision-card'
import type { PhaseRequirement } from '../../lib/vehicle-journey'

/**
 * La tarjeta de decisión de `1a`: la única con sombra y borde índigo, la
 * cara visible de "qué falta para seguir".
 *
 * **El botón primario, en este commit, sigue abriendo el `StateChanger`
 * de siempre** (todos los destinos, con su candado de siempre) — el paso
 * guiado de un solo destino es un commit posterior. Por eso monta el mismo
 * `StateChanger` que la cabecera, con `showPill={false}` porque el estado
 * actual ya lo dice el riel de arriba, y `buttonClassName` para pintarlo
 * como CTA primario en vez del `btn-ghost` de siempre — dos props
 * aditivas, ningún cambio de comportamiento para quien ya lo usa
 * (`/vehiculos/usa/[id]`).
 *
 * `data` ya viene resuelto por `buildDecisionCard()` (`lib/decision-card.ts`):
 * este componente no decide qué frena, solo lo pinta.
 */
export function DecisionCard<T extends PhaseRequirement>({
  data,
  current,
  targets,
  blockedReasons,
  onChangeState,
}: {
  data: DecisionCardData<T>
  current: VehicleState | null
  targets: VehicleState[]
  blockedReasons: Record<string, string>
  onChangeState: (
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-(--color-copper)/45 bg-(--color-surface) px-5 py-4 shadow-(--shadow-theme-md)">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-semibold tracking-[0.12em] text-(--color-copper-ink) uppercase">
            Para continuar
          </p>
          <h2 className="mt-1.5 text-xl leading-tight font-semibold text-(--color-ink)">
            {data.title}
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-(--color-ink-soft)">
            {data.subtitle}
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <StateChanger
            current={current}
            targets={targets}
            blockedReasons={blockedReasons}
            onChange={onChangeState}
            showPill={false}
            label="Destrabar y avanzar"
            buttonClassName="btn btn-copper"
          />
          {/* El botón de `StateChanger` no se renderiza sin `targets`
           *  (fin de la cadena, sin transición configurada) — la pista
           *  describe ESE botón, así que tampoco tiene sentido sin él. */}
          {targets.length > 0 && (
            <span className="text-[11.5px] text-(--color-ink-faint)">
              Valida sin mover nada · podés dejar nota
            </span>
          )}
        </div>
      </div>

      {data.rows.length > 0 && (
        <div className="flex flex-col gap-1">
          {data.rows.map((row) => (
            <div
              key={row.requirement.documentTypeId}
              className={`flex items-center gap-3 rounded-lg border px-3.5 py-1.5 ${
                row.blocking
                  ? 'border-(--color-rust-ink)/35 bg-(--color-rust-soft)'
                  : 'border-(--color-pine-ink)/28 bg-(--color-pine-soft)'
              }`}
            >
              <span
                className={
                  row.blocking
                    ? 'shrink-0 text-(--color-rust-ink)'
                    : 'shrink-0 text-(--color-pine-ink)'
                }
              >
                {row.blocking ? <Lock size={15} /> : <Check size={15} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-(--color-ink)">
                  {row.requirement.documentTypeName}
                </p>
                <p
                  className={`mt-0.5 text-[11.5px] ${
                    row.blocking
                      ? 'text-(--color-rust-ink)'
                      : 'text-(--color-ink-soft)'
                  }`}
                >
                  {row.blocking
                    ? `Falta. Sin este documento aprobado, el servidor rechaza el paso a ${data.target?.name ?? 'esta fase'}.`
                    : `Aprobado. No frena el paso a ${data.target?.name ?? 'esta fase'}.`}
                </p>
              </div>
              <span
                className={`shrink-0 text-[10.5px] font-semibold tracking-[0.09em] uppercase ${
                  row.blocking
                    ? 'text-(--color-rust-ink)'
                    : 'text-(--color-pine-ink)'
                }`}
              >
                {row.blocking ? 'Frena' : 'Subido'}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2.5 border-t border-(--color-line) pt-2.5">
        <Info size={14} className="shrink-0 text-(--color-ink-faint)" />
        <p className="text-xs text-(--color-ink-faint)">
          Lo que frena la salida son los documentos que pide la fase{' '}
          <strong className="font-semibold text-(--color-ink-soft)">
            destino
          </strong>
          , no la actual — igual que valida el servidor.
        </p>
      </div>
    </div>
  )
}
