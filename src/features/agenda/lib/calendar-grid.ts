import {
  instantToZonedInput,
  parseDateOnly,
  serializeDateOnly,
} from '@/lib/dates'

export type CalendarView = 'mes' | 'semana' | 'dia'

export interface MonthGridCell {
  dateKey: string
  dayNumber: number
  inCurrentMonth: boolean
  isToday: boolean
}

export interface MonthGridWeek {
  cells: MonthGridCell[]
}

export interface WeekGridDay {
  dateKey: string
  dayNumber: number
  /** 0 = lunes … 6 = domingo. */
  weekdayIndex: number
  isToday: boolean
}

export interface VisibleRange {
  /** "YYYY-MM-DD", inclusive. */
  startKey: string
  /** "YYYY-MM-DD", exclusivo — el día siguiente al último visible. */
  endKeyExclusive: string
}

export interface WeekEventLayout {
  topPx: number
  heightPx: number
  /** "09:00–10:00", hora de Bolivia. */
  timeRange: string
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Solo valida el formato — un componente fuera de rango hace rollover vía
 * `Date` en vez de fallar, igual que el resto de esta app degrada parámetros
 * inválidos en la URL (clamp, no crash).
 */
export function isDateKey(value: string | null | undefined): value is string {
  return !!value && DATE_KEY_RE.test(value)
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

/** Offset del día de la semana con lunes = 0 (Date.getDay() tiene domingo = 0). */
function mondayOffset(d: Date): number {
  return (d.getDay() + 6) % 7
}

/**
 * Grilla mensual completa (lunes primero), incluyendo arrastre antes/después
 * del mes real. Filas dinámicas (4 a 6 según el mes) a partir del offset del
 * día 1 y el largo real del mes — nunca hardcodeadas.
 */
export function computeMonthGrid(
  anchor: Date,
  todayKey: string,
): MonthGridWeek[] {
  const year = anchor.getFullYear()
  const month = anchor.getMonth()
  const offset = mondayOffset(new Date(year, month, 1))
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const rows = Math.ceil((offset + daysInMonth) / 7)

  const weeks: MonthGridWeek[] = []
  for (let w = 0; w < rows; w++) {
    const cells: MonthGridCell[] = []
    for (let d = 0; d < 7; d++) {
      const dayNum = w * 7 + d - offset + 1
      const date = new Date(year, month, dayNum) // rollover automático a mes anterior/siguiente
      const dateKey = serializeDateOnly(date)
      cells.push({
        dateKey,
        dayNumber: date.getDate(),
        inCurrentMonth: dayNum >= 1 && dayNum <= daysInMonth,
        isToday: dateKey === todayKey,
      })
    }
    weeks.push({ cells })
  }
  return weeks
}

/** Los 7 días (lunes → domingo) de la semana que contiene `anchor`. */
export function computeWeekDays(anchor: Date, todayKey: string): WeekGridDay[] {
  const monday = addDays(anchor, -mondayOffset(anchor))
  const days: WeekGridDay[] = []
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i)
    const dateKey = serializeDateOnly(date)
    days.push({
      dateKey,
      dayNumber: date.getDate(),
      weekdayIndex: i,
      isToday: dateKey === todayKey,
    })
  }
  return days
}

/**
 * Rango de días visible según la vista, para acotar la query — no solo el
 * mes calendario: en vista Mes incluye los días de arrastre del mes anterior
 * y siguiente que también se muestran en la grilla.
 */
export function computeVisibleRange(
  view: CalendarView,
  anchor: Date,
): VisibleRange {
  if (view === 'dia') {
    return {
      startKey: serializeDateOnly(anchor),
      endKeyExclusive: serializeDateOnly(addDays(anchor, 1)),
    }
  }
  if (view === 'semana') {
    const monday = addDays(anchor, -mondayOffset(anchor))
    return {
      startKey: serializeDateOnly(monday),
      endKeyExclusive: serializeDateOnly(addDays(monday, 7)),
    }
  }
  const year = anchor.getFullYear()
  const month = anchor.getMonth()
  const offset = mondayOffset(new Date(year, month, 1))
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const rows = Math.ceil((offset + daysInMonth) / 7)
  return {
    startKey: serializeDateOnly(new Date(year, month, 1 - offset)),
    endKeyExclusive: serializeDateOnly(
      new Date(year, month, 1 - offset + rows * 7),
    ),
  }
}

/**
 * Nueva fecha ancla para ‹/›. En vista mes resetea siempre al día 1 (evita
 * el bug clásico de "31 ene + 1 mes" saltando a marzo por rollover de Date).
 */
export function shiftAnchor(
  anchorKey: string,
  view: CalendarView,
  direction: -1 | 1,
): string {
  const d = parseDateOnly(anchorKey)
  if (!d) {
    return anchorKey
  }
  if (view === 'mes') {
    return serializeDateOnly(
      new Date(d.getFullYear(), d.getMonth() + direction, 1),
    )
  }
  if (view === 'semana') {
    return serializeDateOnly(addDays(d, direction * 7))
  }
  return serializeDateOnly(addDays(d, direction))
}

// Nombres en español como constantes locales (mismo criterio que el propio
// prototipo con sus `dows`/`MONTH_DOW`), indexados genéricamente por
// Date.getDay()/getMonth() en vez de hardcodeados a un mes/año particular.
const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]
const MONTH_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
]
const WEEKDAY_NAMES = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
]

export const WEEKDAY_HEADER_FULL = [
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
]
export const WEEKDAY_HEADER_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

/**
 * Mayúscula solo en la primera letra (mismo criterio que el `cap1` del
 * prototipo) — un `text-transform: capitalize` en CSS pondría en mayúscula
 * cada palabra, incluidos los conectores ("de") de `formatDayTitle`.
 */
function cap1(s: string): string {
  return s.length > 0 ? s[0]!.toUpperCase() + s.slice(1) : s
}

export function formatMonthTitle(anchor: Date): string {
  return cap1(`${MONTH_NAMES[anchor.getMonth()]!} ${anchor.getFullYear()}`)
}

export function formatWeekTitle(days: WeekGridDay[]): string {
  const first = parseDateOnly(days[0]!.dateKey)!
  const last = parseDateOnly(days[6]!.dateKey)!
  const sameMonth =
    first.getMonth() === last.getMonth() &&
    first.getFullYear() === last.getFullYear()
  const firstPart = sameMonth
    ? `${first.getDate()}`
    : `${first.getDate()} ${MONTH_SHORT[first.getMonth()]!}`
  const yearPart =
    first.getFullYear() === last.getFullYear() ? '' : ` ${first.getFullYear()}`
  return cap1(
    `${firstPart}${yearPart} – ${last.getDate()} ${MONTH_SHORT[last.getMonth()]!} ${last.getFullYear()}`,
  )
}

export function formatDayTitle(dateKey: string): string {
  const d = parseDateOnly(dateKey)!
  return cap1(
    `${WEEKDAY_NAMES[d.getDay()]!} ${d.getDate()} de ${MONTH_NAMES[d.getMonth()]!} de ${d.getFullYear()}`,
  )
}

/** Agrupa por clave, preservando el orden de entrada. */
export function groupByDateKey<T>(
  items: T[],
  keyOf: (item: T) => string,
): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const item of items) {
    const key = keyOf(item)
    const list = map.get(key)
    if (list) {
      list.push(item)
    } else {
      map.set(key, [item])
    }
  }
  return map
}

/** Claves de fecha que pertenecen al mes calendario real, excluyendo el
 *  arrastre de los meses vecinos que también trae la grilla (y que sí trae
 *  la query, ver `computeVisibleRange`). */
export function inCurrentMonthDateKeys(weeks: MonthGridWeek[]): Set<string> {
  return new Set(
    weeks.flatMap((w) =>
      w.cells.filter((c) => c.inCurrentMonth).map((c) => c.dateKey),
    ),
  )
}

/**
 * Subtítulo bajo el título de período (primera fila de la card). Mes y
 * Semana muestran un texto distinto para 0 eventos ("Sin eventos..."), no
 * "0 eventos" — Día no lo necesita (no lo pide el prototipo tampoco).
 */
export function formatPeriodSubtitle(
  view: CalendarView,
  count: number,
): string {
  const plural = count === 1 ? 'evento' : 'eventos'
  if (view === 'mes') {
    return count === 0 ? 'Sin eventos este mes' : `${count} ${plural} en el mes`
  }
  if (view === 'semana') {
    return count === 0
      ? 'Sin eventos esta semana'
      : `${count} ${plural} esta semana`
  }
  return `${count} ${plural}`
}

export const WEEK_VIEW_START_HOUR = 7
export const WEEK_VIEW_END_HOUR = 19
export const WEEK_VIEW_ROW_HEIGHT_PX = 56
export const WEEK_VIEW_MIN_BLOCK_HEIGHT_PX = 34
const DEFAULT_BLOCK_MINUTES = 30 // eventos sin ends_at (nullable en BD)

export interface WeekViewHourRange {
  startHour: number
  /** Última hora de label del riel — no la cota de cobertura (= endHour + 1). */
  endHour: number
}

const MINUTES_PER_DAY = 24 * 60

function minutesOfDay(d: Date): number {
  return d.getHours() * 60 + d.getMinutes()
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/**
 * Rango de horas del riel de la vista Semana: 07:00–20:00 (07-19 en labels)
 * como piso, estirado hacia arriba/abajo si algún evento (o tarea, ver
 * `pointInstants`) de la semana cae fuera. Un evento sin `ends_at` cuenta
 * como una hora. El inicio siempre entra al riel con su hora de pared
 * (America/La_Paz). El fin también, salvo que caiga en un día posterior al
 * del inicio o su hora de pared no sea posterior a la del inicio (mismo
 * síntoma: cruzó medianoche) — en ese caso cuenta como fin del día (24:00),
 * nunca como el valor bajo al que "envuelve" la hora de pared, así el tope
 * jamás supera las 24 horas.
 *
 * `pointInstants` son instantes puntuales sin duración (los `due_at` de las
 * tareas de la semana visible, ver `computeWeekPointLayout`) — cada uno solo
 * empuja el piso/techo a incluir su propia hora, SIN el padding de +60min
 * que sí lleva un evento sin `ends_at` (una tarea no necesita esa hora
 * completa de aire visual, se dibuja como un punto fijo, no un bloque).
 * Parámetro opcional y con default `[]` para no romper compatibilidad.
 */
export function computeWeekViewHourRange(
  events: { starts_at: string; ends_at: string | null }[],
  pointInstants: string[] = [],
): WeekViewHourRange {
  let coverageStart = WEEK_VIEW_START_HOUR
  let coverageEnd = WEEK_VIEW_END_HOUR + 1

  for (const e of events) {
    const start = instantToZonedInput(e.starts_at, 'America/La_Paz')
    if (!start) {
      continue
    }
    const end = e.ends_at
      ? instantToZonedInput(e.ends_at, 'America/La_Paz')
      : null
    const startMinutes = minutesOfDay(start)
    coverageStart = Math.min(coverageStart, Math.floor(startMinutes / 60))

    let endMinutes: number
    if (!end) {
      endMinutes = startMinutes + 60
    } else {
      const endWallMinutes = minutesOfDay(end)
      const crossesMidnight =
        !isSameDay(start, end) || endWallMinutes <= startMinutes
      endMinutes = crossesMidnight ? MINUTES_PER_DAY : endWallMinutes
    }
    endMinutes = Math.min(endMinutes, MINUTES_PER_DAY)

    coverageEnd = Math.max(coverageEnd, Math.ceil(endMinutes / 60))
  }

  for (const atISO of pointInstants) {
    const at = instantToZonedInput(atISO, 'America/La_Paz')
    if (!at) {
      continue
    }
    const minutes = minutesOfDay(at)
    coverageStart = Math.min(coverageStart, Math.floor(minutes / 60))
    coverageEnd = Math.max(coverageEnd, Math.floor(minutes / 60) + 1)
  }

  return { startHour: coverageStart, endHour: coverageEnd - 1 }
}

/** `d` ya viene desplazado a hora de pared (ver `instantToZonedInput`) — acá
 *  solo se leen sus componentes, sin volver a convertir. */
function formatZonedClock(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "09:00", hora de pared en Bolivia — nunca la del navegador ni la del
 *  servidor. String vacío si el instante no se puede parsear. Sirve por
 *  igual a eventos (`starts_at`) y tareas (`due_at`, ver `TaskRow`): es
 *  ISO-string-in/string-out, sin ningún concepto de evento o tarea. */
export function formatClockTime(atISO: string): string {
  const d = instantToZonedInput(atISO, 'America/La_Paz')
  return d ? formatZonedClock(d) : ''
}

/** "45 min" / "1 h" / "1 h 30 min" — también la usa `EventFormFields` para el
 *  atajo de duración del formulario y `EventDrawerView` para la tarjeta
 *  "Cuándo", en vez de cada una recalculando lo mismo. */
export function formatDurationShort(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  if (h && m) {
    return `${h} h ${m} min`
  }
  if (h) {
    return `${h} h`
  }
  return `${m} min`
}

/**
 * "AM · 1 h 30 min" / "PM · hora puntual" — meta corto bajo la hora en la
 * fila de la vista Día. Un evento sin `ends_at` no tiene duración real, así
 * que dice "hora puntual" en vez de inventar una (mismos 30 min por defecto
 * que usa `computeWeekEventLayout` solo para el alto del bloque, no para
 * este texto).
 */
export function formatEventTimeMeta(
  startsAt: string,
  endsAt: string | null,
): string {
  const start = instantToZonedInput(startsAt, 'America/La_Paz')
  if (!start) {
    return ''
  }
  const ampm = start.getHours() >= 12 ? 'PM' : 'AM'
  const end = endsAt ? instantToZonedInput(endsAt, 'America/La_Paz') : null
  if (!end) {
    return `${ampm} · hora puntual`
  }
  const minutes = Math.max(
    0,
    Math.round((end.getTime() - start.getTime()) / 60_000),
  )
  return `${ampm} · ${formatDurationShort(minutes)}`
}

/** `d` ya viene desplazado a hora de pared (`instantToZonedInput`). Fórmula
 *  compartida por `computeWeekEventLayout`/`computeWeekPointLayout` — sin
 *  extraerla, un cambio futuro a `WEEK_VIEW_ROW_HEIGHT_PX` (o al redondeo)
 *  podría actualizar una sola copia y desalinear eventos y tareas en el
 *  mismo riel sin que ningún error lo marque. No exportada: es un detalle
 *  de implementación de ambas, no un cálculo que otro módulo necesite. */
function zonedTopPx(d: Date, startHour: number): number {
  return (
    (d.getHours() - startHour) * WEEK_VIEW_ROW_HEIGHT_PX +
    (d.getMinutes() / 60) * WEEK_VIEW_ROW_HEIGHT_PX
  )
}

/**
 * Posición/alto en px (escala 56px por hora desde `startHour`, por defecto
 * las 07:00) y el rótulo de rango horario, en hora de Bolivia — nunca la del
 * navegador ni la del servidor. `startHour` debe ser el mismo que usa el
 * riel que la contiene (ver `computeWeekViewHourRange`) para que la fila
 * calculada acá coincida con la fila que el riel dibuja.
 */
export function computeWeekEventLayout(
  startsAt: string,
  endsAt: string | null,
  startHour: number = WEEK_VIEW_START_HOUR,
): WeekEventLayout {
  const start = instantToZonedInput(startsAt, 'America/La_Paz')
  if (!start) {
    return { topPx: 0, heightPx: WEEK_VIEW_MIN_BLOCK_HEIGHT_PX, timeRange: '' }
  }
  const end = endsAt ? instantToZonedInput(endsAt, 'America/La_Paz') : null
  const durationMin = end
    ? Math.max(0, (end.getTime() - start.getTime()) / 60_000)
    : DEFAULT_BLOCK_MINUTES

  const topPx = zonedTopPx(start, startHour)
  const heightPx = Math.max(
    WEEK_VIEW_MIN_BLOCK_HEIGHT_PX,
    (durationMin / 60) * WEEK_VIEW_ROW_HEIGHT_PX - 3,
  )

  const endForLabel =
    end ?? new Date(start.getTime() + DEFAULT_BLOCK_MINUTES * 60_000)

  return {
    topPx,
    heightPx,
    timeRange: `${formatZonedClock(start)}–${formatZonedClock(endForLabel)}`,
  }
}

/** Altura fija de un marcador de tarea en la vista Semana — nunca
 *  proporcional a una duración que una tarea no tiene. */
export const WEEK_VIEW_TASK_MARKER_HEIGHT_PX = 22

export interface WeekPointLayout {
  topPx: number
  /** "09:00" — nunca un rango: una tarea es un punto, no fabrica un fin. */
  timeLabel: string
}

/**
 * Posición en px de un instante PUNTUAL (el `due_at` de una tarea) en el
 * mismo riel que `computeWeekEventLayout`. A propósito NO calcula ninguna
 * altura por duración (usa `zonedTopPx`, la misma fórmula, para no
 * desalinearse del riel) — la altura de un marcador de tarea es la
 * constante `WEEK_VIEW_TASK_MARKER_HEIGHT_PX`, decidida por quien la
 * dibuja, no por esta función. Es la respuesta a "no estirar una tarea a
 * una duración falsa de 30 minutos sólo para que entre en la grilla".
 */
export function computeWeekPointLayout(
  atISO: string,
  startHour: number = WEEK_VIEW_START_HOUR,
): WeekPointLayout {
  const at = instantToZonedInput(atISO, 'America/La_Paz')
  if (!at) {
    return { topPx: 0, timeLabel: '' }
  }
  return { topPx: zonedTopPx(at, startHour), timeLabel: formatZonedClock(at) }
}
