import { Check } from 'lucide-react'
import { fmtDate } from '@/lib/dates'
import { fmtUsd } from '@/lib/utils'
import type { LogisticsStep } from '../../lib/stepper-status'
import {
  PhaseBlockCard,
  PhaseBlockEmpty,
  PhaseBlockItem,
} from './phase-block-card'

/** Lo mínimo de un gasto para resumirlo acá, sin importar tipos de `vehiculos`. */
export interface PhaseSpendRow {
  expense_category_name: string
  amount_usd: number | null
}

/**
 * `Antes`: cómo llegó hasta acá.
 *
 * Tres cosas, en este orden: cuándo entró a la fase actual, qué plata lleva
 * imputada y qué documento quedó aprobado en el camino.
 *
 * ⚠ **La plata va por CATEGORÍA, no por fase, y la tarjeta lo dice.**
 * El prototipo escribe "Grúa a patio USA: $340 imputados", que suena a gasto
 * imputado a una fase — pero `vehicle_expenses` **no tiene `state_id`**: un
 * gasto se imputa a un vehículo y a una categoría, nunca a una fase. Atribuirlo
 * cruzando la fecha del gasto contra `logistics_state_spans` sería una
 * inferencia presentada como hecho. Los nombres de categoría ya espejan las
 * fases ("Grúa / traslado a patio USA", "Almacenaje / warehouse USA"…), así que
 * el dato que la gente busca está — solo que se llama por su nombre real.
 * §B.4 del rediseño lo deja anotado como recomendación y esto la sigue.
 */
export function PhaseBeforeCard({
  previousStep,
  enteredAt,
  spend,
}: {
  /** Última fase completada antes de la actual, si hubo. */
  previousStep: LogisticsStep | null
  /** Cuándo entró a la fase actual. */
  enteredAt: string | null
  /** Gastos del vehículo, ya agregados por categoría y ordenados por monto. */
  spend: PhaseSpendRow[]
}) {
  const topSpend = spend.slice(0, 2)
  const totalUsd = spend.reduce((acc, row) => acc + (row.amount_usd ?? 0), 0)
  const hasAnything =
    previousStep != null || enteredAt != null || topSpend.length > 0

  return (
    <PhaseBlockCard kicker="Antes" icon={Check} tone="neutral">
      {!hasAnything ? (
        <PhaseBlockEmpty>
          Todavía no hay nada registrado antes de esta fase.
        </PhaseBlockEmpty>
      ) : null}

      {previousStep?.completedAt ? (
        <PhaseBlockItem tone="done">
          Venía de {previousStep.state.name}, cerrada el{' '}
          {fmtDate(previousStep.completedAt)}.
        </PhaseBlockItem>
      ) : null}

      {enteredAt ? (
        <PhaseBlockItem tone="done">
          Entró a la fase actual el {fmtDate(enteredAt)}.
        </PhaseBlockItem>
      ) : null}

      {topSpend.map((row) => (
        <PhaseBlockItem key={row.expense_category_name} tone="done">
          {row.expense_category_name}: {fmtUsd(row.amount_usd ?? 0)} imputados.
        </PhaseBlockItem>
      ))}

      {spend.length > topSpend.length ? (
        <PhaseBlockItem tone="muted">
          Y {spend.length - topSpend.length} categoría
          {spend.length - topSpend.length === 1 ? '' : 's'} más:{' '}
          {fmtUsd(totalUsd)} en total. El gasto se imputa por categoría, no por
          fase.
        </PhaseBlockItem>
      ) : null}
    </PhaseBlockCard>
  )
}
