/**
 * La fecha como se teclea en una celda de la hoja: `dd/mm/aaaa`, como en el
 * Excel. Una `<input type="date">` parte la fecha en tres segmentos que se
 * recorren con Tab, y eso rompe el «Tab pasa a la celda de al lado»: una celda de
 * texto con esta conversión no.
 *
 * Acepta `d/m/aa`, `dd/mm/aaaa`, con `/`, `-` o `.` de separador, y también el
 * ISO `aaaa-mm-dd`. Un año de dos cifras es 20aa. Puro y sin React.
 */

import { isRealIsoDate } from './item-fields'

export type DateInputResult =
  { ok: true; iso: string | null } | { ok: false; error: string }

const ERROR = 'Escribí la fecha como dd/mm/aaaa.'

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0')
}

/** `''` → `{ ok: true, iso: null }` (borrar el valor). */
export function parseDateInput(text: string): DateInputResult {
  const t = text.trim()
  if (t === '') {
    return { ok: true, iso: null }
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) {
    return isRealIsoDate(t) ? { ok: true, iso: t } : { ok: false, error: ERROR }
  }

  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t)
  if (!m) {
    return { ok: false, error: ERROR }
  }
  const day = Number(m[1])
  const month = Number(m[2])
  const year = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3])
  const iso = `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`
  return isRealIsoDate(iso) ? { ok: true, iso } : { ok: false, error: ERROR }
}

/** `2026-10-05` → `05/10/2026`; lo que no es una fecha ISO queda vacío. */
export function formatDateInput(iso: string | null | undefined): string {
  if (!iso || !isRealIsoDate(iso)) {
    return ''
  }
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}
