/**
 * La línea de tiempo de un vehículo USA (S1): **una sola**, con cada cambio de
 * fase y su nota, y las notas sueltas ubicadas por su momento entre fases, lo más
 * nuevo arriba. Puro y sin React.
 *
 * LA NOTA DE UN CAMBIO DE FASE tiene dos orígenes y la línea de tiempo los
 * distingue:
 *   - **editable**: `change_vehicle_state` dejó una fila en `vehicle_notes`
 *     vinculada a esa fila del historial (`history_id`). Es la que se edita o se
 *     borra, y sólo su autor.
 *   - **de sólo lectura**: el cambio no tiene fila en `vehicle_notes` pero el
 *     historial sí trae una nota (`vehicle_state_history.note`): las anteriores a
 *     S1 y la automática de `process_ended_auctions`. No se puede tocar.
 * Si la nota editable **se borró**, el cambio de fase queda sin nota: el texto del
 * historial NO reaparece (quien la borró no quiere verla, y el historial sigue
 * guardándolo como evidencia en la base).
 *
 * UNA NOTA SUELTA se ubica por su momento (`created_at`): la fase en la que estaba
 * el vehículo entonces es la de destino del último cambio anterior a ella.
 */

export const VEHICLE_NOTE_MAX_BODY = 2000

/** Un documento del vehículo que lleva una nota. El archivo se firma aparte. */
export interface TimelineDocument {
  id: string
  filename: string | null
  mimeType: string | null
  sizeBytes: number | null
  /** `uploaded` = por revisar · `approved` · `rejected` · `pending`. */
  status: string
  storagePath: string | null
  documentTypeName: string | null
  createdAt: string
}

/** Una nota con fila en `vehicle_notes`, vista por quien mira. */
export interface TimelineNoteData {
  id: string
  body: string
  authorId: string | null
  authorName: string | null
  /** Cuándo se escribió (ISO con zona). */
  createdAt: string
  /** Cuándo se editó por última vez; `null` si nunca. */
  editedAt: string | null
  /** La escribió quien mira: la única que puede editar o borrar. La base lo exige igual. */
  mine: boolean
  documents: TimelineDocument[]
}

export type MoveNote =
  | { kind: 'editable'; note: TimelineNoteData }
  | { kind: 'readonly'; body: string }

export interface TimelineMove {
  kind: 'move'
  /** La fila de `vehicle_state_history`. */
  id: string
  at: string
  /** `null` = primera entrada al flujo. */
  fromName: string | null
  toName: string
  authorName: string | null
  /** `null` = el cambio no tiene nota (o su nota se borró). */
  note: MoveNote | null
}

export interface TimelineLooseNote extends TimelineNoteData {
  kind: 'note'
  /** Su momento en la línea de tiempo: cuándo se escribió. */
  at: string
  /** La fase en la que estaba el vehículo cuando se escribió; `null` si aún no tenía ninguna. */
  phaseName: string | null
}

export type TimelineEntry = TimelineMove | TimelineLooseNote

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
  /** La fila del historial a la que está vinculada; `null` = nota suelta. */
  historyId: string | null
  body: string
  createdAt: string
  updatedAt: string
  createdBy: string | null
  deletedAt: string | null
  documents: readonly TimelineDocument[]
}

export interface BuildVehicleTimelineInput {
  moves: readonly RawMove[]
  /** TODAS las del vehículo, también las borradas: una nota de fase borrada tapa la del historial. */
  notes: readonly RawNote[]
  stateNames: ReadonlyMap<string, string>
  profileNames: ReadonlyMap<string, string>
  currentUserId: string | null
}

const PHASE_DELETED = 'Fase eliminada'

function time(iso: string): number {
  return Date.parse(iso)
}

export function buildVehicleTimeline(
  input: BuildVehicleTimelineInput,
): TimelineEntry[] {
  const name = (id: string | null) =>
    id ? (input.profileNames.get(id) ?? null) : null
  const stateName = (id: string) => input.stateNames.get(id) ?? PHASE_DELETED

  const toData = (n: RawNote): TimelineNoteData => ({
    id: n.id,
    body: n.body,
    authorId: n.createdBy,
    authorName: name(n.createdBy),
    createdAt: n.createdAt,
    editedAt: time(n.updatedAt) > time(n.createdAt) ? n.updatedAt : null,
    mine: n.createdBy != null && n.createdBy === input.currentUserId,
    documents: [...n.documents],
  })

  // La nota de cada cambio de fase, viva o borrada. Una fila del historial tiene a lo sumo una.
  const byHistory = new Map<string, RawNote>()
  for (const n of input.notes) {
    if (n.historyId != null) {
      byHistory.set(n.historyId, n)
    }
  }

  const moves = [...input.moves]
    .map((m): TimelineMove => {
      const linked = byHistory.get(m.id)
      let note: MoveNote | null = null
      if (linked != null) {
        note =
          linked.deletedAt == null
            ? { kind: 'editable', note: toData(linked) }
            : null
      } else if (m.note != null && m.note.trim() !== '') {
        note = { kind: 'readonly', body: m.note }
      }
      return {
        kind: 'move',
        id: m.id,
        at: m.changedAt,
        fromName: m.fromStateId ? stateName(m.fromStateId) : null,
        toName: stateName(m.toStateId),
        authorName: name(m.changedBy),
        note,
      }
    })
    .sort((a, b) => time(a.at) - time(b.at))

  // La fase en la que estaba el vehículo en un instante: el destino del último cambio anterior.
  const phaseAt = (iso: string): string | null => {
    let phase: string | null = null
    for (const m of moves) {
      if (time(m.at) > time(iso)) {
        break
      }
      phase = m.toName
    }
    return phase
  }

  const loose = input.notes
    .filter((n) => n.historyId == null && n.deletedAt == null)
    .map((n): TimelineLooseNote => ({
      kind: 'note',
      at: n.createdAt,
      ...toData(n),
      phaseName: phaseAt(n.createdAt),
    }))

  // Lo más nuevo arriba. A igual instante, la nota suelta va por encima del cambio (se escribió
  // después de él); el id es sólo el desempate para que el orden sea estable entre renders.
  return [...moves, ...loose].sort((a, b) => {
    const at = time(a.at) - time(b.at)
    if (at !== 0) {
      return -at
    }
    if (a.kind !== b.kind) {
      return a.kind === 'note' ? -1 : 1
    }
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
  })
}

/**
 * Cuántas notas hay a la vista en la línea de tiempo: las sueltas y las de cada cambio de
 * fase (editables o de sólo lectura). Es el número de la carátula del cajón *Bitácora*.
 * La nota de fase que su autor borró no cuenta (la línea de tiempo ya la saca), y un cambio
 * de fase sin nota tampoco.
 */
export function countTimelineNotes(entries: readonly TimelineEntry[]): number {
  return entries.reduce(
    (n, e) => n + (e.kind === 'note' ? 1 : e.note != null ? 1 : 0),
    0,
  )
}
