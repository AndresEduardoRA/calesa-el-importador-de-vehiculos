import { fromZonedTime, toZonedTime } from 'date-fns-tz'
import type { Dims } from './types'
import { MONTHS_LONG_ES } from './constants'

export function computeDims(
  width: number,
  height: number,
  baseWidth = 1080,
): Dims {
  // El diseño base es el "story" 1080×1920. `hScale` escala por ancho (paddings
  // laterales, miniaturas); `scale` es la escala de AJUSTE por la dimensión
  // limitante, para que el contenido (tipos y espaciados verticales) no se
  // desborde en formatos más bajos (cuadrado, retrato). En "story" ambos = 1.
  const baseHeight = (baseWidth * 16) / 9 // 1920
  const hScale = width / baseWidth
  const scale = Math.min(hScale, height / baseHeight)
  const SIDE = Math.round(64 * hScale)
  const THUMB_GAP = Math.round(12 * hScale)
  const THUMB_COLS = width === height ? 3 : 4
  const THUMB_W = Math.max(
    1,
    Math.floor((width - SIDE * 2 - THUMB_GAP * (THUMB_COLS - 1)) / THUMB_COLS),
  )
  // Miniaturas más ALTAS para que se vea más del vehículo (antes 0.6 = tira muy
  // recortada). Usamos ~0.72 (cercano a la proporción real de las fotos) y sólo
  // reducimos un poco en formatos bajos, con un piso para que no queden "cortadas".
  const THUMB_RATIO = 0.72
  const shrink = Math.max(0.9, Math.min(1, scale / hScale))
  const THUMB_H = Math.round(THUMB_W * THUMB_RATIO * shrink)
  return {
    W: width,
    H: height,
    SIDE,
    THUMB_W,
    THUMB_H,
    THUMB_GAP,
    THUMB_COLS,
    scale,
  }
}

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
