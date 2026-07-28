import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import { MONTHS_LONG_ES } from './constants'

// 24h → "03:20 PM" (12h con AM/PM y cero a la izquierda, como pidió el cliente).
function to12h(hours: number, minutes: number) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const ampm = hours >= 12 ? 'PM' : 'AM'
  let h12 = hours % 12
  if (h12 === 0) {
    h12 = 12
  }
  return `${pad(h12)}:${pad(minutes)} ${ampm}`
}

export function formatAuctionDate(
  auctionDate: string | null,
  auctionEndAt: string | null,
  displayTz = 'America/La_Paz',
  yardTz = 'America/Los_Angeles',
) {
  if (auctionEndAt) {
    const isUTC =
      auctionEndAt.includes('Z') || /[+-]\d{2}:?\d{2}$/.test(auctionEndAt)
    if (isUTC) {
      const d = new Date(auctionEndAt)
      // Hora en la zona de visualización, formateada a 12h con AM/PM.
      const hm = d.toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: displayTz,
      })
      const [hh, mm] = hm.split(':').map(Number) as [number, number]
      return {
        // "10 de mayo" (minúsculas, legible para el texto bajo el nombre)
        dateStr: d.toLocaleDateString('es-BO', {
          day: 'numeric',
          month: 'long',
          timeZone: displayTz,
        }),
        timeStr: to12h(hh, mm),
      }
    }
    const m = auctionEndAt.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/)
    if (m) {
      const wc = new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!)
      const shifted = toZonedTime(fromZonedTime(wc, yardTz), displayTz)
      return {
        dateStr: `${shifted.getDate()} de ${MONTHS_LONG_ES[shifted.getMonth()]}`,
        timeStr: to12h(shifted.getHours(), shifted.getMinutes()),
      }
    }
  }
  if (auctionDate) {
    const m = auctionDate.match(/(\d{4})-(\d{2})-(\d{2})/)
    if (m) {
      return {
        dateStr: `${+m[3]!} de ${MONTHS_LONG_ES[+m[2]! - 1]}`,
        timeStr: null,
      }
    }
  }
  return { dateStr: null, timeStr: null }
}
