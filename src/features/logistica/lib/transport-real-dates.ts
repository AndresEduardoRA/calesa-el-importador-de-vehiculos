/**
 * Espejo puro de `vehicle_transport_real_dates_guard()` (SQL): las dos llegadas REALES de
 * `vehicle_transport` (`chile_arrived_at`, `workshop_arrived_at`). La base manda (23514, también
 * por la API y por la edición en grupo); esto sólo deja avisar antes de llamarla, con las mismas
 * palabras, como la action hace con `eta < departed_at`.
 *
 * Las fechas son `YYYY-MM-DD`: se comparan como texto. `today` es la fecha de HOY EN LA PAZ
 * (`boliviaToday()`), nunca la del servidor.
 */
export interface RealArrivalDates {
  departedAt: string | null
  chileArrivedAt: string | null
  workshopArrivedAt: string | null
}

/** `2026-10-05` → `05/10/2026`, el formato de los mensajes de la base. */
export function ddmmyyyy(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** El primer problema (el mismo orden que el trigger) o `null` si las fechas son coherentes. */
export function realArrivalDatesError(
  dates: RealArrivalDates,
  today: string,
): string | null {
  const { departedAt, chileArrivedAt, workshopArrivedAt } = dates
  if (chileArrivedAt && departedAt && chileArrivedAt < departedAt) {
    return `La llegada a Chile (${ddmmyyyy(chileArrivedAt)}) no puede ser anterior a la salida (${ddmmyyyy(departedAt)}). Corregí la que esté mal.`
  }
  if (
    workshopArrivedAt &&
    chileArrivedAt &&
    workshopArrivedAt < chileArrivedAt
  ) {
    return `La llegada al chapista (${ddmmyyyy(workshopArrivedAt)}) no puede ser anterior a la llegada a Chile (${ddmmyyyy(chileArrivedAt)}). Corregí la que esté mal.`
  }
  if (chileArrivedAt && chileArrivedAt > today) {
    return `La llegada a Chile (${ddmmyyyy(chileArrivedAt)}) no puede ser posterior a hoy (${ddmmyyyy(today)}). Para lo que viene está la llegada estimada.`
  }
  if (workshopArrivedAt && workshopArrivedAt > today) {
    return `La llegada al chapista (${ddmmyyyy(workshopArrivedAt)}) no puede ser posterior a hoy (${ddmmyyyy(today)}). Para lo que viene está la llegada estimada.`
  }
  return null
}
