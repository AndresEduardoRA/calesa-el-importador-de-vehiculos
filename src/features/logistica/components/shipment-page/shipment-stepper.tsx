import { Check, CircleDot, Circle } from 'lucide-react'
import { fmtDayMonth } from '@/lib/dates'
import type { ShipmentStep } from '../../lib/shipment-journey'

/**
 * El riel de 4 pasos de `Embarque · detalle` (`docs/rediseno/logistica.dc.html`).
 *
 * Presentacional puro sobre `deriveShipmentSteps` — mismo reparto de
 * responsabilidades que `LogisticsStepper`/`lib/stepper-status.ts`, pero no es
 * ese componente: un embarque no tiene las 12 fases de `VehicleState` que
 * `LogisticsStepper` exige, tiene `status` + tres fechas (ver el comentario de
 * `deriveShipmentSteps`). Lo que sí reusa es el vocabulario visual —los mismos
 * tres tonos, pine/copper/línea— para que las dos superficies de logística se
 * lean como la misma app.
 */
const NODE_CLASS: Record<ShipmentStep['status'], string> = {
  completo:
    'border-(--color-pine-ink)/40 bg-(--color-pine-soft) text-(--color-pine-ink)',
  en_curso:
    'border-(--color-copper) bg-(--color-copper) text-white shadow-(--shadow-focus-ring)',
  pendiente:
    'border-(--color-line) bg-(--color-surface) text-(--color-line-strong)',
}

const LABEL_CLASS: Record<ShipmentStep['status'], string> = {
  completo: 'font-medium text-(--color-ink)',
  en_curso: 'font-semibold text-(--color-ink)',
  pendiente: 'font-medium text-(--color-ink-faint)',
}

export function ShipmentStepper({ steps }: { steps: ShipmentStep[] }) {
  const lastDone = steps.reduce(
    (acc, s, i) => (s.status === 'completo' ? i : acc),
    -1,
  )
  const currentIndex = steps.findIndex((s) => s.status === 'en_curso')
  const reachedIndex = currentIndex >= 0 ? currentIndex : lastDone

  return (
    <ol className="flex items-start gap-0 overflow-x-auto overflow-y-hidden">
      {steps.map((step, i) => {
        const Icon =
          step.status === 'completo'
            ? Check
            : step.status === 'en_curso'
              ? CircleDot
              : Circle
        return (
          <li
            key={step.label}
            className="relative min-w-20 flex-1 pt-[26px]"
            title={step.label}
          >
            {i > 0 ? (
              <span
                className={`absolute top-[9px] right-0 left-0 h-0.5 ${
                  i <= reachedIndex ? 'bg-(--color-pine)' : 'bg-(--color-line)'
                }`}
              />
            ) : null}
            <span
              className={`absolute top-0 left-1/2 -ml-2.5 flex h-5 w-5 items-center justify-center rounded-full border-2 ${NODE_CLASS[step.status]}`}
            >
              <Icon size={10} strokeWidth={3} aria-hidden />
            </span>
            <div className="px-1 text-center">
              <div
                className={`line-clamp-2 h-[18px] text-[11px] leading-snug ${LABEL_CLASS[step.status]}`}
              >
                {step.label}
              </div>
              {step.at ? (
                <div className="tabular mt-1 text-[10px] leading-none text-(--color-ink-faint)">
                  {fmtDayMonth(step.at)}
                </div>
              ) : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
