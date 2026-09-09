import { Check, Circle, CircleDot, Lock, type LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtDayMonth } from '@/lib/dates'
import type {
  LogisticsStep,
  LogisticsStepStatus,
} from '@/features/logistica/lib/stepper-status'
import { STEP_STATUS_LABEL } from './logistics-step-row'

/**
 * Tono de cada nodo. Los cuatro salen de tokens del tema, no de hex sueltos:
 * `completo` y `bloqueado` son literalmente `.badge-pine` y `.badge-rust`
 * —el prototipo se dibujó sobre esta misma paleta—, `en_curso` es el copper
 * relleno con el halo de foco que el tema ya define, y `sin_registro` es
 * superficie con el borde normal.
 *
 * `-ink` y no el hue base en los tres que pintan un ICONO sobre relleno claro:
 * el hue base no conmuta con el tema y en oscuro se cae por debajo de 4.5:1
 * (regla de `CLAUDE.md`). `en_curso` es la excepción legítima —ahí el copper es
 * RELLENO y el icono va en blanco encima—.
 */
const NODE_CLASS: Record<LogisticsStepStatus, string> = {
  completo:
    'border-(--color-pine-ink)/40 bg-(--color-pine-soft) text-(--color-pine-ink)',
  en_curso:
    'border-(--color-copper) bg-(--color-copper) text-white shadow-(--shadow-focus-ring)',
  bloqueado:
    'border-(--color-rust-ink)/40 bg-(--color-rust-soft) text-(--color-rust-ink)',
  sin_registro:
    'border-(--color-line) bg-(--color-surface) text-(--color-line-strong)',
}

/** La etiqueta debajo del nodo. El peso distingue "acá estoy" del resto. */
const LABEL_CLASS: Record<LogisticsStepStatus, string> = {
  completo: 'font-medium text-(--color-ink)',
  en_curso: 'font-semibold text-(--color-ink)',
  bloqueado: 'font-semibold text-(--color-rust-ink)',
  sin_registro: 'font-medium text-(--color-ink-faint)',
}

/**
 * Las mismas cuatro formas que `StepIcon`, a 10 px y heredando el color del
 * nodo (`currentColor`) en vez de traer el suyo: acá el color lo pone el
 * relleno, y un icono con clase propia pelearía con él. La forma sigue siendo
 * la que distingue los estados — el color nunca es la única señal.
 */
const NODE_ICON: Record<LogisticsStepStatus, LucideIcon> = {
  completo: Check,
  en_curso: CircleDot,
  bloqueado: Lock,
  sin_registro: Circle,
}

/** Qué dice el mono debajo de la etiqueta. Vacío para lo que todavía no pasó. */
function nodeMeta(step: LogisticsStep, daysInCurrentPhase: number | null) {
  switch (step.status) {
    case 'completo':
      return step.completedAt ? fmtDayMonth(step.completedAt) : ''
    case 'en_curso':
      return daysInCurrentPhase != null ? `${daysInCurrentPhase} d` : ''
    case 'bloqueado':
      return 'bloqueado'
    case 'sin_registro':
      return ''
  }
}

/**
 * El recorrido del vehículo: las 12 fases de la cadena en una fila horizontal,
 * cada una con su estado (`completo` · `en_curso` · `bloqueado` ·
 * `sin_registro`).
 *
 * Presentacional puro: recibe los `steps` ya derivados por
 * `deriveLogisticsSteps` y los tres números de la cabecera ya calculados por
 * `lib/vehicle-journey`. No consulta ni deriva nada.
 *
 * **Las etiquetas son el `name` de `vehicle_states`, no una constante.** El
 * prototipo usa nombres cortos inventados ("Patio USA", "Grúa USA") que no
 * existen en la BD; §B.9 del rediseño ya decidió que gana el catálogo, porque
 * el nombre es dato editable desde `/configuracion/flujos`. Se recortan a dos
 * líneas, igual que en la cinta de La cadena.
 *
 * **Ningún nodo `en_curso` no es un bug**: un vehículo en una fase jubilada
 * (§E.1) o fuera de la cadena tiene los 12 nodos entre `completo` y
 * `sin_registro`. Quién lo explica es `RetiredPhaseNotice`, arriba de esta
 * banda — dejar los 12 en gris sin decir nada leería "no arrancó", que es
 * falso.
 *
 * El acordeón vertical que esto reemplazó (`LogisticsStepList`) sobrevivía solo
 * para el tab "Flujo" del drawer operativo; G11 retiró el drawer y se lo llevó.
 */
export function LogisticsStepper({
  steps,
  daysInCurrentPhase,
  elapsedDays,
  remaining,
  title = 'El camino de este vehículo',
  showMeta = true,
}: {
  steps: LogisticsStep[]
  /** Días en la fase actual — el meta del nodo `en_curso`. */
  daysInCurrentPhase: number | null
  /** Días desde que entró a la cadena. `null` si nunca entró. */
  elapsedDays: number | null
  /** Fases por delante. `null` cuando el vehículo está fuera de la cadena. */
  remaining: number | null
  /** Rótulo de la cabecera. Default: el de la ficha de un vehículo real. */
  title?: string
  /** Oculta "recorrido N d · quedan N pasos": no aplica sin un vehículo real
   *  detrás (ej. el drawer explicativo del flujo, que reusa este componente
   *  sobre el catálogo entero). */
  showMeta?: boolean
}) {
  if (steps.length === 0) {
    return null
  }

  // El riel de cada nodo es el tramo a su IZQUIERDA, así que el primero no
  // lleva. Se pinta en verde hasta donde el vehículo llegó: la fase actual si
  // la hay, y si no —jubilado, fuera de la cadena— hasta el último paso
  // completo, que es hasta donde el recorrido efectivamente avanzó.
  const currentIndex = steps.findIndex((s) => s.status === 'en_curso')
  const lastDone = steps.reduce(
    (acc, s, i) => (s.status === 'completo' ? i : acc),
    -1,
  )
  const reachedIndex = currentIndex >= 0 ? currentIndex : lastDone

  return (
    <Card className="px-4 py-4 sm:px-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          {title}
        </span>
        <span className="h-px flex-1 bg-(--color-line)" />
        {showMeta && (
          <span className="text-xs text-(--color-ink-faint)">
            {elapsedDays != null ? (
              <>
                recorrido{' '}
                <span className="tabular font-semibold text-(--color-ink)">
                  {elapsedDays} d
                </span>
              </>
            ) : (
              'sin recorrido registrado'
            )}
            {remaining != null && remaining > 0
              ? ` · quedan ${remaining} paso${remaining === 1 ? '' : 's'}`
              : ''}
          </span>
        )}
      </div>

      <ol className="flex items-start gap-0 overflow-x-auto overflow-y-hidden">
        {steps.map((step, i) => {
          const Icon = NODE_ICON[step.status]
          const meta = nodeMeta(step, daysInCurrentPhase)
          return (
            <li
              key={step.state.id}
              className="relative min-w-16 flex-1 pt-[26px]"
              title={`${step.state.name} — ${STEP_STATUS_LABEL[step.status]}${
                step.blockedReason ? `: ${step.blockedReason}` : ''
              }`}
            >
              {i > 0 ? (
                <span
                  className={`absolute top-[9px] right-0 left-0 h-0.5 ${
                    i <= reachedIndex
                      ? 'bg-(--color-pine)'
                      : 'bg-(--color-line)'
                  }`}
                />
              ) : null}
              <span
                className={`absolute top-0 left-1/2 -ml-2.5 flex h-5 w-5 items-center justify-center rounded-full border-2 ${NODE_CLASS[step.status]}`}
              >
                <Icon size={10} strokeWidth={3} aria-hidden />
              </span>
              <div className="px-1 text-center">
                {/* Alto fijo de dos líneas, como el prototipo: con nombres de
                    largo muy distinto ("RUAT en trámite" contra "Chapería
                    finalizada / control de calidad") las etiquetas libres
                    desalinean las fechas de abajo. El nombre completo queda en
                    el `title` de la fila. */}
                <div
                  className={`line-clamp-2 h-[26px] text-[9.5px] leading-snug break-words ${LABEL_CLASS[step.status]}`}
                >
                  {step.state.name}
                </div>
                {meta ? (
                  <div className="tabular mt-1 text-[10px] leading-none text-(--color-ink-faint)">
                    {meta}
                  </div>
                ) : null}
              </div>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}
