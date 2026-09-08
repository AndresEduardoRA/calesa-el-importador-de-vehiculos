import { describe, expect, it } from 'vitest'
import {
  DOCUMENT_TASK_BUCKETS,
  assignDocumentTaskBucket,
  buildDocumentTaskGroups,
  emptyDocumentTaskCounts,
  shortAttribution,
  type DocumentTaskBucket,
  type DocumentTaskFacts,
  type DocumentTaskRowFacts,
} from './document-task-buckets'

/** Las combinaciones alcanzables: `docStatus` fija el bucket sin mirar
 *  `isBlockingRequirement`, así que solo hace falta variar ese campo cuando
 *  `docStatus` es `null` — pero se agotan las 6 igual, para que quede escrito
 *  que las otras 4 no cambian nada. */
function allFactCombinations(): DocumentTaskFacts[] {
  const out: DocumentTaskFacts[] = []
  for (const docStatus of ['uploaded', 'rejected', null] as const) {
    for (const isBlockingRequirement of [false, true]) {
      out.push({ docStatus, isBlockingRequirement })
    }
  }
  return out
}

function candidate(
  id: string,
  facts: DocumentTaskFacts,
  overrides: Partial<DocumentTaskRowFacts> = {},
): DocumentTaskRowFacts {
  return {
    ...facts,
    vehicleId: id,
    vehicleLot: `560000${id}`,
    vehicleName: `Vehículo ${id}`,
    currentStateName: 'En patio/warehouse USA',
    currentStateColor: '#fb923c',
    documentTypeName: 'Título de propiedad',
    targetStateName: facts.docStatus == null ? 'Embarcado (naviera)' : null,
    notes: facts.docStatus === 'rejected' ? 'ilegible' : null,
    uploadedBy: facts.docStatus === 'uploaded' ? 'user-1' : null,
    uploadedByName: facts.docStatus === 'uploaded' ? 'Ana Pérez' : null,
    referenceAt: '2026-09-01T12:00:00Z',
    ...overrides,
  }
}

const ALL_BUCKET_IDS: DocumentTaskBucket[] = DOCUMENT_TASK_BUCKETS.map(
  (b) => b.id,
)

describe('la partición de Archivos por tareas', () => {
  it('es exhaustiva: las 6 combinaciones de hechos caen en un bucket conocido', () => {
    const combos = allFactCombinations()
    expect(combos).toHaveLength(6)

    for (const facts of combos) {
      const bucket = assignDocumentTaskBucket(facts)
      expect(
        ALL_BUCKET_IDS,
        `sin grupo para ${JSON.stringify(facts)}`,
      ).toContain(bucket)
    }
  })

  it('es mutuamente excluyente: cada candidato cae en exactamente un bucket', () => {
    const universe = allFactCombinations().flatMap((facts, i) =>
      [0, 1, 2].map((k) => candidate(`${i}-${k}`, facts)),
    )

    const byBucket = new Map<DocumentTaskBucket, Set<string>>(
      ALL_BUCKET_IDS.map((id) => [id, new Set<string>()]),
    )
    for (const c of universe) {
      byBucket.get(assignDocumentTaskBucket(c))?.add(c.vehicleId)
    }

    const sizes = ALL_BUCKET_IDS.map((id) => byBucket.get(id)?.size ?? 0)
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(universe.length)

    for (const a of ALL_BUCKET_IDS) {
      for (const b of ALL_BUCKET_IDS) {
        if (a === b) {
          continue
        }
        const overlap = [...(byBucket.get(a) ?? [])].filter((id) =>
          byBucket.get(b)?.has(id),
        )
        expect(overlap, `${a} y ${b} comparten ids`).toHaveLength(0)
      }
    }
  })

  it('una fila rechazada nunca cae en falta-y-bloquea, aunque el tipo sea bloqueante', () => {
    // Un candidato con docStatus='rejected' y isBlockingRequirement=true (el
    // caso real: se subió, se rechazó, y el tipo sigue siendo bloqueante para
    // el destino) tiene que ir a "rechazados", nunca a "falta-y-bloquea".
    expect(
      assignDocumentTaskBucket({
        docStatus: 'rejected',
        isBlockingRequirement: true,
      }),
    ).toBe('rechazados')
  })

  it('una fila subida nunca cae en falta-y-bloquea, con el mismo argumento', () => {
    expect(
      assignDocumentTaskBucket({
        docStatus: 'uploaded',
        isBlockingRequirement: true,
      }),
    ).toBe('por-revisar')
  })

  it('los 5 requisitos no bloqueantes de G3 son falta-no-bloqueante, nunca falta-y-bloquea', () => {
    // Caso de regresión explícito: un requisito is_blocking=false ausente
    // (los 5 que sembró G3 para 016/019/022/009/008) no puede encender
    // "Falta y bloquea" — la única diferencia con un bloqueante ausente es
    // este campo.
    expect(
      assignDocumentTaskBucket({
        docStatus: null,
        isBlockingRequirement: false,
      }),
    ).toBe('falta-no-bloqueante')
    expect(
      assignDocumentTaskBucket({
        docStatus: null,
        isBlockingRequirement: true,
      }),
    ).toBe('falta-y-bloquea')
  })

  it('el silencioso completa la partición sin dibujarse', () => {
    const silent = DOCUMENT_TASK_BUCKETS.find(
      (b) => b.id === 'falta-no-bloqueante',
    )
    expect(silent?.visible).toBe(false)
  })
})

describe('buildDocumentTaskGroups', () => {
  it('el total de cada grupo es el conteo del resumen, no el largo de las filas', () => {
    const counts = {
      ...emptyDocumentTaskCounts(),
      'falta-y-bloquea': 5,
      'por-revisar': 7,
      rechazados: 2,
      'falta-no-bloqueante': 3,
    }
    const rows = [
      candidate('1', { docStatus: null, isBlockingRequirement: true }),
    ]

    const view = buildDocumentTaskGroups({ rows, counts })

    expect(view.total).toBe(14)
    expect(view.nonBlockingResting).toBe(3)
    const bloquea = view.groups.find((g) => g.id === 'falta-y-bloquea')
    expect(bloquea?.total).toBe(5)
    expect(bloquea?.rows).toHaveLength(1)
  })

  it('arma la nota de cada grupo con el vocabulario del prototipo', () => {
    const rows = [
      candidate('1', { docStatus: null, isBlockingRequirement: true }),
      candidate('2', { docStatus: 'uploaded', isBlockingRequirement: false }),
      candidate('3', { docStatus: 'rejected', isBlockingRequirement: false }),
    ]
    const counts = {
      ...emptyDocumentTaskCounts(),
      'falta-y-bloquea': 1,
      'por-revisar': 1,
      rechazados: 1,
    }

    const view = buildDocumentTaskGroups({ rows, counts })

    expect(
      view.groups.find((g) => g.id === 'falta-y-bloquea')?.rows[0]?.nota,
    ).toBe('Bloquea Embarcado (naviera)')
    expect(
      view.groups.find((g) => g.id === 'por-revisar')?.rows[0]?.nota,
    ).toContain('Cargado')
    expect(view.groups.find((g) => g.id === 'rechazados')?.rows[0]?.nota).toBe(
      'Rechazado: ilegible',
    )
  })

  it('solo dibuja los tres grupos visibles, en el orden del prototipo', () => {
    const view = buildDocumentTaskGroups({
      rows: [],
      counts: emptyDocumentTaskCounts(),
    })
    expect(view.groups.map((g) => g.id)).toEqual([
      'falta-y-bloquea',
      'por-revisar',
      'rechazados',
    ])
  })
})

describe('shortAttribution', () => {
  it('abrevia al estilo "Ana P."', () => {
    expect(shortAttribution('Ana Pérez')).toBe('Ana P.')
  })

  it('deja un nombre de una sola palabra tal cual', () => {
    expect(shortAttribution('Ana')).toBe('Ana')
  })

  it('devuelve null sin nombre', () => {
    expect(shortAttribution(null)).toBeNull()
  })
})
