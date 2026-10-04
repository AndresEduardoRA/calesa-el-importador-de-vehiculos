import { describe, expect, it } from 'vitest'
import {
  INBOX_BUCKETS,
  VISIBLE_INBOX_BUCKETS,
  assignInboxBucket,
  buildInboxGroups,
  emptyInboxCounts,
  missingDocsLabel,
  uploadLabel,
  type InboxBucketId,
  type InboxFacts,
  type InboxVehicleFacts,
} from './inbox-buckets'

const TODAY = '2026-09-07'

function allFactCombinations(): InboxFacts[] {
  const out: InboxFacts[] = []
  for (const inChain of [false, true]) {
    for (const hasNextPhase of [false, true]) {
      for (const isBlocked of [false, true]) {
        out.push({ inChain, hasNextPhase, isBlocked })
      }
    }
  }
  return out
}

function vehicle(id: string, facts: InboxFacts): InboxVehicleFacts {
  return {
    ...facts,
    missingBlockingDocs: facts.isBlocked ? ['Título de propiedad'] : [],
    vehicleId: id,
    lot: `560000${id}`,
    name: `Vehículo ${id}`,
    stateName: 'En patio/warehouse USA',
    stateColor: '#fb923c',
    stateEnteredAt: '2026-09-01T12:00:00Z',
    nextStateId: facts.hasNextPhase ? 'next-state' : null,
    nextStateName: facts.hasNextPhase ? 'Siguiente fase' : null,
  }
}

const ALL_BUCKET_IDS: InboxBucketId[] = [
  'fuera-de-la-cadena',
  'bloqueado',
  'listo-para-avanzar',
  'sin-pendientes',
]

describe('la partición de la Bandeja del día', () => {
  it('es exhaustiva y mutuamente excluyente', () => {
    const combos = allFactCombinations()
    expect(combos).toHaveLength(8)
    for (const facts of combos) {
      expect(ALL_BUCKET_IDS).toContain(assignInboxBucket(facts))
    }
  })

  it('los dos grupos visibles cierran con el alcance', () => {
    const counts = emptyInboxCounts()
    const universe = allFactCombinations().map((facts, i) =>
      vehicle(String(i), facts),
    )
    for (const row of universe) {
      counts[assignInboxBucket(row)] += 1
    }
    const view = buildInboxGroups({ rows: universe, counts, today: TODAY })

    expect(view.scopeTotal).toBe(universe.length)
    expect(view.visibleTotal + view.outOfChain + view.nothingPending).toBe(
      view.scopeTotal,
    )
    expect(view.groups.map((g) => g.id)).toEqual([
      'bloqueado',
      'listo-para-avanzar',
    ])
  })
})

describe('la regla de precedencia', () => {
  it('fuera de la cadena gana antes que cualquier trabajo visible', () => {
    expect(
      assignInboxBucket({
        inChain: false,
        hasNextPhase: true,
        isBlocked: true,
      }),
    ).toBe('fuera-de-la-cadena')
  })

  it('bloqueado gana antes que listo para avanzar', () => {
    expect(
      assignInboxBucket({
        inChain: true,
        hasNextPhase: true,
        isBlocked: true,
      }),
    ).toBe('bloqueado')
  })

  it('el orden del array es la precedencia y solo hay dos grupos visibles', () => {
    expect(INBOX_BUCKETS.map((b) => b.id)).toEqual(ALL_BUCKET_IDS)
    expect(VISIBLE_INBOX_BUCKETS.map((b) => b.id)).toEqual([
      'bloqueado',
      'listo-para-avanzar',
    ])
  })
})

describe('los casos no felices', () => {
  it('sin destino cae en el bucket silencioso, no en «listo»', () => {
    expect(
      assignInboxBucket({
        inChain: true,
        hasNextPhase: false,
        isBlocked: false,
      }),
    ).toBe('sin-pendientes')
  })

  it('la bandeja vacía conserva el alcance silencioso', () => {
    const counts = emptyInboxCounts()
    counts['sin-pendientes'] = 12
    counts['fuera-de-la-cadena'] = 3
    const view = buildInboxGroups({ rows: [], counts, today: TODAY })

    expect(view.visibleTotal).toBe(0)
    expect(view.scopeTotal).toBe(15)
    expect(view.nothingPending).toBe(12)
    expect(view.outOfChain).toBe(3)
  })
})

describe('el copy de las filas', () => {
  it('pluraliza los documentos que faltan', () => {
    expect(missingDocsLabel(['Título de propiedad'])).toBe(
      'Falta Título de propiedad',
    )
    expect(missingDocsLabel(['MIC/DTA', 'DUI'])).toBe('Faltan MIC/DTA y DUI')
    expect(missingDocsLabel([])).toBe('')
  })

  it('el botón bloqueado no elige un documento cuando falta más de uno', () => {
    expect(uploadLabel(['Bill of Lading'])).toBe('Subir Bill of Lading')
    expect(uploadLabel(['MIC/DTA', 'DUI'])).toBe('Subir documentos')
  })

  it('una espera a repuestos no se resuelve subiendo un archivo: «Ver qué falta» (E2); mezclada con un documento, «Subir documentos»', () => {
    const wait = 'Repuestos en «Instalado» (llegaron 2 de 3)'
    expect(uploadLabel([wait])).toBe('Ver qué falta')
    expect(
      uploadLabel([wait, 'Repuestos en «Cargado» (llegaron 0 de 1)']),
    ).toBe('Ver qué falta')
    expect(uploadLabel(['DUI', wait])).toBe('Subir documentos')
    // Un dato o un documento solo sigue como siempre.
    expect(uploadLabel(['Naviera'])).toBe('Subir Naviera')
  })

  it('cada grupo visible redacta su acción', () => {
    const counts = emptyInboxCounts()
    const rows = [
      vehicle('b', { inChain: true, hasNextPhase: true, isBlocked: true }),
      vehicle('l', { inChain: true, hasNextPhase: true, isBlocked: false }),
    ]
    for (const row of rows) {
      counts[assignInboxBucket(row)] += 1
    }
    const view = buildInboxGroups({ rows, counts, today: TODAY })

    expect(view.groups.map((g) => g.rows[0]?.falta)).toEqual([
      'Falta Título de propiedad',
      'Pasa a Siguiente fase',
    ])
    expect(view.groups.map((g) => g.rows[0]?.action.kind)).toEqual([
      'upload',
      'advance',
    ])
  })
})
