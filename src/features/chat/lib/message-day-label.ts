import { es } from 'date-fns/locale'
import { formatInTimeZone } from 'date-fns-tz'
import { boliviaDateKey } from '@/lib/dates'

const TZ = 'America/La_Paz'

/**
 * Etiqueta del separador de día del hilo (`chat.dc.html`, "Miércoles 26 de
 * agosto"/"Hoy"/"Ayer") — puro, sin I/O: recibe el `created_at` de un
 * mensaje y hoy se calcula en el momento de renderizar (no viene de la
 * base). Distinto de `fmtDate`/`fmtDayMonth` (`@/lib/dates`, formato corto
 * numérico): acá el mockup usa el nombre del día completo.
 */
export function formatMessageDayLabel(createdAtIso: string): string {
  const key = boliviaDateKey(createdAtIso)
  const todayKey = boliviaDateKey(new Date().toISOString())
  const yesterdayKey = boliviaDateKey(
    new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  )

  if (key === todayKey) {
    return 'Hoy'
  }
  if (key === yesterdayKey) {
    return 'Ayer'
  }

  const label = formatInTimeZone(
    new Date(createdAtIso),
    TZ,
    "EEEE d 'de' MMMM",
    { locale: es },
  )
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/** Agrupa mensajes consecutivos del mismo día de Bolivia — para intercalar el separador entre grupos. */
export function isNewMessageDay(
  previousCreatedAtIso: string | undefined,
  createdAtIso: string,
): boolean {
  if (!previousCreatedAtIso) {
    return true
  }
  return boliviaDateKey(previousCreatedAtIso) !== boliviaDateKey(createdAtIso)
}
