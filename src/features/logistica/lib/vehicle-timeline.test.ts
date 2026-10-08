import { describe, expect, it } from 'vitest'

import {
  buildVehicleTimeline,
  countTimelineNotes,
  type RawMove,
  type RawNote,
  type TimelineDocument,
  type TimelineEntry,
  type TimelineLooseNote,
  type TimelineMove,
} from './vehicle-timeline'

const STATES = new Map([
  ['s1', 'En subasta'],
  ['s2', 'En puerto'],
  ['s3', 'En camino'],
])
const PROFILES = new Map([
  ['u1', 'Ana'],
  ['u2', 'Beto'],
])

const base = {
  stateNames: STATES,
  profileNames: PROFILES,
  currentUserId: 'u1',
}

function move(over: Partial<RawMove> & Pick<RawMove, 'id'>): RawMove {
  return {
    changedAt: '2026-09-10T15:00:00Z',
    fromStateId: null,
    toStateId: 's1',
    note: null,
    changedBy: 'u1',
    ...over,
  }
}

function note(over: Partial<RawNote> & Pick<RawNote, 'id'>): RawNote {
  return {
    historyId: null,
    body: 'texto',
    createdAt: '2026-09-10T15:00:00Z',
    updatedAt: '2026-09-10T15:00:00Z',
    createdBy: 'u1',
    deletedAt: null,
    documents: [],
    ...over,
  }
}

const moveOf = (entries: TimelineEntry[], id: string) =>
  entries.find((e): e is TimelineMove => e.kind === 'move' && e.id === id)!
const noteOf = (entries: TimelineEntry[], id: string) =>
  entries.find((e): e is TimelineLooseNote => e.kind === 'note' && e.id === id)!

describe('buildVehicleTimeline: el orden', () => {
  it('mezcla cambios de fase y notas sueltas por momento, lo más nuevo arriba', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [
        move({ id: 'm1', changedAt: '2026-09-10T15:00:00Z' }),
        move({
          id: 'm2',
          changedAt: '2026-09-20T15:00:00Z',
          fromStateId: 's1',
          toStateId: 's2',
        }),
      ],
      notes: [note({ id: 'n1', createdAt: '2026-09-15T15:00:00Z' })],
    })
    expect(entries.map((e) => e.id)).toEqual(['m2', 'n1', 'm1'])
  })

  it('compara instantes, no textos: +00:00 y Z, y un huso distinto, ordenan igual', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [move({ id: 'm1', changedAt: '2026-09-10T15:00:00+00:00' })],
      notes: [
        // 14:00-04:00 = 18:00Z: es DESPUÉS del cambio aunque el texto "14" sea menor que "15".
        note({ id: 'n1', createdAt: '2026-09-10T14:00:00-04:00' }),
        // 10:00-04:00 = 14:00Z: antes.
        note({ id: 'n0', createdAt: '2026-09-10T10:00:00-04:00' }),
      ],
    })
    expect(entries.map((e) => e.id)).toEqual(['n1', 'm1', 'n0'])
  })

  it('a igual instante la nota va encima del cambio, y el desempate por id es estable', () => {
    const at = '2026-09-10T15:00:00Z'
    const entries = buildVehicleTimeline({
      ...base,
      moves: [move({ id: 'm1', changedAt: at })],
      notes: [
        note({ id: 'na', createdAt: at }),
        note({ id: 'nb', createdAt: at }),
      ],
    })
    expect(entries.map((e) => e.id)).toEqual(['nb', 'na', 'm1'])
  })

  it('un vehículo sin nada da una línea vacía', () => {
    expect(buildVehicleTimeline({ ...base, moves: [], notes: [] })).toEqual([])
  })
})

describe('buildVehicleTimeline: el cambio de fase', () => {
  it('nombra las fases (la primera entrada no tiene origen) y quién lo hizo', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [
        move({ id: 'm1' }),
        move({
          id: 'm2',
          changedAt: '2026-09-20T15:00:00Z',
          fromStateId: 's1',
          toStateId: 's2',
          changedBy: 'u2',
        }),
      ],
      notes: [],
    })
    expect(moveOf(entries, 'm1')).toMatchObject({
      fromName: null,
      toName: 'En subasta',
      authorName: 'Ana',
    })
    expect(moveOf(entries, 'm2')).toMatchObject({
      fromName: 'En subasta',
      toName: 'En puerto',
      authorName: 'Beto',
    })
  })

  it('una fase borrada del catálogo no rompe la línea de tiempo', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [move({ id: 'm1', fromStateId: 'gone', toStateId: 'gone2' })],
      notes: [],
    })
    expect(moveOf(entries, 'm1')).toMatchObject({
      fromName: 'Fase eliminada',
      toName: 'Fase eliminada',
    })
  })

  it('con fila en vehicle_notes la nota del cambio es EDITABLE, y trae autor, documentos y «mía»', () => {
    const doc: TimelineDocument = {
      id: 'd1',
      filename: 'dui.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 10,
      status: 'uploaded',
      storagePath: 'v/1-dui.pdf',
      documentTypeName: 'DUI',
      createdAt: '2026-09-10T15:00:00Z',
    }
    const entries = buildVehicleTimeline({
      ...base,
      moves: [move({ id: 'm1', note: '  Llegó  ' })],
      notes: [
        note({
          id: 'n1',
          historyId: 'm1',
          body: 'Llegó',
          documents: [doc],
        }),
      ],
    })
    const m = moveOf(entries, 'm1')
    expect(m.note).toMatchObject({
      kind: 'editable',
      note: {
        id: 'n1',
        body: 'Llegó',
        authorName: 'Ana',
        mine: true,
        documents: [doc],
      },
    })
    // Y la nota vinculada NO aparece además como nota suelta.
    expect(entries.map((e) => e.id)).toEqual(['m1'])
  })

  it('el texto editado gana sobre el del historial (que sigue diciendo lo que se escribió)', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [move({ id: 'm1', note: 'original' })],
      notes: [note({ id: 'n1', historyId: 'm1', body: 'corregida' })],
    })
    const m = moveOf(entries, 'm1')
    expect(m.note).toMatchObject({
      kind: 'editable',
      note: { body: 'corregida' },
    })
  })

  it('sin fila en vehicle_notes pero con nota en el historial: de SÓLO LECTURA', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [
        move({ id: 'm1', note: 'Cambio automático al vencer la subasta' }),
      ],
      notes: [],
    })
    expect(moveOf(entries, 'm1').note).toEqual({
      kind: 'readonly',
      body: 'Cambio automático al vencer la subasta',
    })
  })

  it('sin nota, o con una en blanco, el cambio no lleva nota', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [
        move({ id: 'm1', note: null }),
        move({ id: 'm2', note: ' \n\t ', changedAt: '2026-09-11T15:00:00Z' }),
      ],
      notes: [],
    })
    expect(moveOf(entries, 'm1').note).toBeNull()
    expect(moveOf(entries, 'm2').note).toBeNull()
  })

  it('si la nota editable se BORRÓ, el cambio queda sin nota: el texto del historial no reaparece', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [move({ id: 'm1', note: 'texto original' })],
      notes: [
        note({
          id: 'n1',
          historyId: 'm1',
          deletedAt: '2026-09-12T15:00:00Z',
        }),
      ],
    })
    expect(moveOf(entries, 'm1').note).toBeNull()
    expect(entries).toHaveLength(1)
  })

  it('una nota de un cambio que ya no está en la lista (más viejo que el tope) no aparece como suelta', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [],
      notes: [note({ id: 'n1', historyId: 'viejo' })],
    })
    expect(entries).toEqual([])
  })
})

describe('buildVehicleTimeline: las notas sueltas', () => {
  const moves = [
    move({ id: 'm1', changedAt: '2026-09-10T15:00:00Z', toStateId: 's1' }),
    move({
      id: 'm2',
      changedAt: '2026-09-20T15:00:00Z',
      fromStateId: 's1',
      toStateId: 's2',
    }),
  ]

  it('se ubican en la fase en la que estaba el vehículo en su momento', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves,
      notes: [
        note({ id: 'antes', createdAt: '2026-09-01T15:00:00Z' }),
        note({ id: 'entre', createdAt: '2026-09-15T15:00:00Z' }),
        note({ id: 'despues', createdAt: '2026-09-25T15:00:00Z' }),
      ],
    })
    expect(noteOf(entries, 'antes').phaseName).toBeNull()
    expect(noteOf(entries, 'entre').phaseName).toBe('En subasta')
    expect(noteOf(entries, 'despues').phaseName).toBe('En puerto')
    expect(entries.map((e) => e.id)).toEqual([
      'despues',
      'm2',
      'entre',
      'm1',
      'antes',
    ])
  })

  it('una nota escrita en el mismo instante del cambio ya cuenta como de la fase nueva', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves,
      notes: [note({ id: 'justo', createdAt: '2026-09-20T15:00:00Z' })],
    })
    expect(noteOf(entries, 'justo').phaseName).toBe('En puerto')
  })

  it('una nota suelta borrada no aparece', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves,
      notes: [note({ id: 'n1', deletedAt: '2026-09-21T15:00:00Z' })],
    })
    expect(entries.map((e) => e.id)).toEqual(['m2', 'm1'])
  })

  it('trae sus documentos', () => {
    const doc: TimelineDocument = {
      id: 'd1',
      filename: 'foto.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 5,
      status: 'uploaded',
      storagePath: 'v/1-foto.jpg',
      documentTypeName: 'Foto',
      createdAt: '2026-09-15T15:00:00Z',
    }
    const entries = buildVehicleTimeline({
      ...base,
      moves,
      notes: [
        note({ id: 'n1', createdAt: '2026-09-15T15:00:00Z', documents: [doc] }),
      ],
    })
    expect(noteOf(entries, 'n1').documents).toEqual([doc])
  })
})

describe('buildVehicleTimeline: autoría y edición', () => {
  it('«mía» es sólo de quien la escribió; una nota sin autor (perfil borrado) no es de nadie', () => {
    const entries = buildVehicleTimeline({
      ...base,
      currentUserId: 'u1',
      moves: [],
      notes: [
        note({ id: 'propia', createdBy: 'u1' }),
        note({ id: 'ajena', createdBy: 'u2' }),
        note({ id: 'huerfana', createdBy: null }),
      ],
    })
    expect(noteOf(entries, 'propia')).toMatchObject({
      mine: true,
      authorName: 'Ana',
    })
    expect(noteOf(entries, 'ajena')).toMatchObject({
      mine: false,
      authorName: 'Beto',
    })
    expect(noteOf(entries, 'huerfana')).toMatchObject({
      mine: false,
      authorName: null,
    })
  })

  it('sin sesión nadie es dueño de nada', () => {
    const entries = buildVehicleTimeline({
      ...base,
      currentUserId: null,
      moves: [],
      notes: [note({ id: 'n1', createdBy: 'u1' })],
    })
    expect(noteOf(entries, 'n1').mine).toBe(false)
  })

  it('«editada» sale cuando updated_at es posterior a created_at', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [],
      notes: [
        note({ id: 'sin' }),
        note({ id: 'con', updatedAt: '2026-09-11T15:00:00Z' }),
      ],
    })
    expect(noteOf(entries, 'sin').editedAt).toBeNull()
    expect(noteOf(entries, 'con').editedAt).toBe('2026-09-11T15:00:00Z')
  })
})

describe('countTimelineNotes', () => {
  it('cuenta las sueltas y las de cada cambio de fase (editables y de sólo lectura); un cambio sin nota no suma', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [
        move({
          id: 'm1',
          changedAt: '2026-09-01T15:00:00Z',
          note: 'sola en historial',
        }),
        move({ id: 'm2', changedAt: '2026-09-02T15:00:00Z', note: 'editable' }),
        move({ id: 'm3', changedAt: '2026-09-03T15:00:00Z' }),
      ],
      notes: [
        note({ id: 'n1', historyId: 'm2', createdAt: '2026-09-02T15:00:00Z' }),
        note({ id: 'n2', createdAt: '2026-09-04T15:00:00Z' }),
      ],
    })
    expect(countTimelineNotes(entries)).toBe(3)
  })

  it('una nota borrada (suelta o de fase) no cuenta, y sin nada son cero', () => {
    const entries = buildVehicleTimeline({
      ...base,
      moves: [move({ id: 'm1', note: 'texto' })],
      notes: [
        note({ id: 'n1', historyId: 'm1', deletedAt: '2026-09-12T15:00:00Z' }),
        note({ id: 'n2', deletedAt: '2026-09-12T15:00:00Z' }),
      ],
    })
    expect(countTimelineNotes(entries)).toBe(0)
    expect(countTimelineNotes([])).toBe(0)
  })
})
