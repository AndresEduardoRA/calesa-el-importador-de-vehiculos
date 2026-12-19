/**
 * Tramos de antigüedad de "Por cobrar".
 *
 * **Los cortes NO son 30/60/90.** Ese reparto es el default contable de un
 * negocio que factura a 30 días; acá el cobro tiene otra forma, y está a la
 * vista en los propios datos: cada venta se cobra con una escalera de cuatro
 * pagos —`Reserva`, `Cuota 1`, `Cuota 2`, `Saldo final`— separados ~8 días
 * entre sí (`vehicle_payments.concept` + `payment_date` en la base local:
 * 2026-08-07 / 08-15 / 08-23 / 08-31). Un plan completo cierra en **alrededor
 * de un mes**, no en un trimestre.
 *
 * Con cortes de 30/60/90 sobre esa realidad, un cliente que va perfecto en su
 * plan y otro que ya venció el `Saldo final` caen en el mismo tramo, y los dos
 * últimos tramos quedan vacíos casi siempre: cuatro barras que dicen lo que
 * dirían dos. Los cortes de acá parten la escalera donde la escalera se parte:
 *
 * - `≤ 15 d` — todavía no llegó ni a la `Cuota 2`. Nada que reclamar.
 * - `16 – 30 d` — el plan está corriendo; el `Saldo final` todavía no venció.
 * - `31 – 45 d` — se pasó del plan completo. Acá empieza el seguimiento.
 * - `+ 45 d` — deuda vieja: ya no es demora, es una venta con problema.
 *
 * La antigüedad se cuenta desde `sales.sale_date`, no desde el último pago:
 * lo que envejece es la venta, no el silencio del cliente.
 */
export interface AgingBucket {
  key: 'al-dia' | 'plan' | 'vencido' | 'viejo'
  label: string
  /** Días desde la venta, inclusive. */
  fromDays: number
  /** Días desde la venta, inclusive. `null` = sin tope. */
  toDays: number | null
  /** Cómo se pinta el monto y la barra. Ver la regla `-ink` de .claude/rules/ui.md. */
  tone: 'neutral' | 'copper' | 'amber' | 'rust'
}

export const AGING_BUCKETS: readonly AgingBucket[] = [
  {
    key: 'al-dia',
    label: 'Al día · ≤ 15 días',
    fromDays: 0,
    toDays: 15,
    tone: 'neutral',
  },
  {
    key: 'plan',
    label: 'En plan · 16 – 30 días',
    fromDays: 16,
    toDays: 30,
    tone: 'copper',
  },
  {
    key: 'vencido',
    label: 'Se pasó del plan · 31 – 45 días',
    fromDays: 31,
    toDays: 45,
    tone: 'amber',
  },
  {
    key: 'viejo',
    label: 'Deuda vieja · + 45 días',
    fromDays: 46,
    toDays: null,
    tone: 'rust',
  },
] as const

/**
 * A qué tramo cae una deuda de `days` días. Los negativos (una venta con fecha
 * futura, que el schema no impide) caen al primer tramo: es lo más nuevo que
 * existe, no un quinto tramo.
 */
export function agingBucketFor(days: number): AgingBucket {
  const found = AGING_BUCKETS.find(
    (b) => days >= b.fromDays && (b.toDays == null || days <= b.toDays),
  )
  return found ?? (AGING_BUCKETS[0] as AgingBucket)
}

/**
 * Días de calendario entre dos fechas `YYYY-MM-DD`. Se comparan como fechas
 * puras en UTC —los dos strings ya vienen resueltos en calendario Bolivia— así
 * que no hay horas ni DST en juego y la resta es exacta.
 */
export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(
    Number(from.slice(0, 4)),
    Number(from.slice(5, 7)) - 1,
    Number(from.slice(8, 10)),
  )
  const b = Date.UTC(
    Number(to.slice(0, 4)),
    Number(to.slice(5, 7)) - 1,
    Number(to.slice(8, 10)),
  )
  return Math.round((b - a) / 86_400_000)
}
