import { formatInTimeZone } from 'date-fns-tz'
import { boliviaToday } from '@/lib/dates'

const TZ = 'America/La_Paz'

export type ReminderBucket = 'vencido' | 'hoy' | 'proximo'

/**
 * Clasifica una fecha contra "hoy" en hora Bolivia.
 *
 * Nació para los recordatorios del asesor, donde solo aplica a los `pending`
 * (un completado o cancelado no tiene noción de "vencido"). El inicio de admin
 * la reusa tal cual para los plazos de tributos y la ETA de embarques: es la
 * misma pregunta —¿esta fecha ya pasó, es hoy, o falta?— resuelta en el
 * calendario de Bolivia y no en UTC, que es lo que importa cuando la columna
 * es `date` y el servidor está en UTC-0.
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
