/**
 * La línea de tiempo de un repuesto (§6.3): **una sola**, con los cambios de fase
 * (con su nota) y las notas sueltas mezclados por fecha, lo más nuevo arriba.
 *
 * La fecha de un cambio de fase es el día —en la zona de Bolivia— en que ocurrió;
 * la de una nota es la que se le puso al cargarla (`happened_on`), que puede ser
 * anterior a hoy: así aterrizan los comentarios del Excel. Dentro de un mismo día
 * manda la hora en que se registró. Puro y sin React.
 */

import { formatInTimeZone } from 'date-fns-tz'

const TZ = 'America/La_Paz'

export interface TimelineMove {
  kind: 'move'
  id: string
  /** Día (`YYYY-MM-DD`, hora de Bolivia) en que se movió. */
  date: string
  /** Cuándo se registró (ISO con zona). */
  at: string
  /** `null` = primera entrada al flujo. */
  fromName: string | null
  toName: string
  note: string | null
  authorName: string | null
}

export interface TimelineNote {
  kind: 'note'
  id: string
  /** El día que se le puso a la nota. */
  date: string
  at: string
  body: string
  authorId: string | null
  authorName: string | null
}

/** El alta del repuesto: cuándo se cargó y quién. */
export interface TimelineCreated {
  kind: 'created'
  id: string
  date: string
  at: string
  authorName: string | null
}

export type TimelineEntry = TimelineMove | TimelineNote | TimelineCreated

/**
 * ¿Es un movimiento de stock (B8) y no un cambio de fase? «Pasó a stock» y «Salió
 * del stock» se guardan como una fila del historial con la misma fase de origen y
 * de destino (el historial no se borra nunca, a diferencia de una nota): no hay
 * flecha que dibujar.
 */
export function isStockEvent(entry: TimelineMove): boolean {
  return entry.fromName != null && entry.fromName === entry.toName
}

export interface RawMove {
  id: string
  changedAt: string
  fromStateId: string | null
  toStateId: string
  note: string | null
  changedBy: string | null
}

export interface RawNote {
  id: string
  body: string
  happenedOn: string
  createdAt: string
  createdBy: string | null
}

export interface BuildTimelineInput {
  moves: readonly RawMove[]
  notes: readonly RawNote[]
  createdAt: string
  createdBy: string | null
  stateNames: ReadonlyMap<string, string>
  profileNames: ReadonlyMap<string, string>
}

/** El día (hora de Bolivia) de un instante ISO. */
export function dayInLaPaz(iso: string): string {
  return formatInTimeZone(new Date(iso), TZ, 'yyyy-MM-dd')
}

export function buildTimeline(input: BuildTimelineInput): TimelineEntry[] {
  const name = (id: string | null) =>
    id ? (input.profileNames.get(id) ?? null) : null

  const entries: TimelineEntry[] = [
    {
      kind: 'created',
      id: 'created',
      date: dayInLaPaz(input.createdAt),
      at: input.createdAt,
      authorName: name(input.createdBy),
    },
    ...input.moves.map((m): TimelineMove => ({
      kind: 'move',
      id: m.id,
      date: dayInLaPaz(m.changedAt),
      at: m.changedAt,
      fromName: m.fromStateId
        ? (input.stateNames.get(m.fromStateId) ?? 'Fase eliminada')
        : null,
      toName: input.stateNames.get(m.toStateId) ?? 'Fase eliminada',
      note: m.note,
      authorName: name(m.changedBy),
    })),
    ...input.notes.map((n): TimelineNote => ({
      kind: 'note',
      id: n.id,
      date: n.happenedOn,
      at: n.createdAt,
      body: n.body,
      authorId: n.createdBy,
      authorName: name(n.createdBy),
    })),
  ]

  // Lo más nuevo arriba: primero el día, después la hora de registro; el id es
  // sólo el desempate para que el orden sea estable entre renders.
  return entries.sort((a, b) => {
    if (a.date !== b.date) {
      return a.date < b.date ? 1 : -1
    }
    if (a.at !== b.at) {
      return a.at < b.at ? 1 : -1
    }
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
  })
}
