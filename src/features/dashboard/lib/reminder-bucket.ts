import { formatInTimeZone } from 'date-fns-tz'
import { boliviaToday } from '@/lib/dates'

const TZ = 'America/La_Paz'

export type ReminderBucket = 'vencido' | 'hoy' | 'proximo'

/**
 * Clasifica una fecha de recordatorio contra "hoy" en hora Bolivia. Solo
 * aplica a recordatorios `pending` — completados/cancelados no tienen noción
 * de "vencido".
 */
export function reminderBucket(date: string): ReminderBucket {
  const day = formatInTimeZone(date, TZ, 'yyyy-MM-dd')
  const today = boliviaToday()

  if (day < today) {
    return 'vencido'
  }
  if (day === today) {
    return 'hoy'
  }
  return 'proximo'
}
