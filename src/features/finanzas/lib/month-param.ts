import {
  currentBoliviaMonth,
  shiftMonth,
} from '@/features/dashboard/lib/bolivia-month'

/**
 * Param de URL con el mes que se está mirando. Ausente = mes en curso, así el
 * enlace del nav y la pestaña "en curso" son la misma URL.
 */
export const MONTH_PARAM = 'mes'

/** Cuántos meses hacia atrás acepta el param. Es la ventana de la serie. */
export const MONTH_PARAM_WINDOW = 6

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

/**
 * Angosta el `?mes=` a un mes válido dentro de la ventana que la pantalla sabe
 * consultar. Cualquier otra cosa —basura, un mes del futuro, uno de hace tres
 * años— cae al mes en curso en vez de producir una pantalla vacía que se leería
 * como "no hubo movimiento".
 *
 * Es el único punto de lectura del param, igual que `sanitizeReturnTo()` lo es
 * de `returnTo`.
 */
export function sanitizeMonthParam(raw: string | undefined): {
  month: string
  currentMonth: string
} {
  const { month: currentMonth } = currentBoliviaMonth()
  if (raw == null || !MONTH_RE.test(raw)) {
    return { month: currentMonth, currentMonth }
  }
  // Comparación lexicográfica: `YYYY-MM` ordena igual como string que como
  // fecha, así que no hace falta parsear nada.
  const oldest = shiftMonth(currentMonth, -(MONTH_PARAM_WINDOW - 1))
  if (raw > currentMonth || raw < oldest) {
    return { month: currentMonth, currentMonth }
  }
  return { month: raw, currentMonth }
}
