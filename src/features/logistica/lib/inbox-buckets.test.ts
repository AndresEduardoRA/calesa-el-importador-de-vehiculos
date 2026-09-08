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

/** Las 2⁵ combinaciones de hechos, sin excepción. */
function allFactCombinations(): InboxFacts[] {
  const out: InboxFacts[] = []
  for (const inChain of [false, true]) {
    for (const hasNextPhase of [false, true]) {
      for (const isBlocked of [false, true]) {
        for (const customsOverdue of [false, true]) {
          for (const shipmentPending of [false, true]) {
            out.push({
              inChain,
              hasNextPhase,
              isBlocked,
              customsOverdue,
              shipmentPending,
            })
          }
        }
      }
    }
  }
  return out
}

function vehicle(
  id: string,
  facts: InboxFacts,
  overrides: Partial<InboxVehicleFacts> = {},
): InboxVehicleFacts {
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
    nextStateName: facts.hasNextPhase ? 'Embarcado (naviera)' : null,
    customsDeclarationId: facts.customsOverdue ? 'dec-1' : null,
    customsDuiNumber: facts.customsOverdue ? '2026-C-105012' : null,
    customsTaxDueDate: facts.customsOverdue ? '2026-08-08' : null,
    shipmentId: facts.shipmentPending ? 'ship-1' : null,
    shipmentReference: facts.shipmentPending ? 'MSCU-2026-0468' : null,
    shipmentEta: facts.shipmentPending ? '2026-08-17T18:45:20Z' : null,
    ...overrides,
  }
}

const ALL_BUCKET_IDS: InboxBucketId[] = [
  'fuera-de-la-cadena',
  'bloqueado',
  'vencido-aduana',
  'embarque-por-cerrar',
  'listo-para-avanzar',
  'sin-pendientes',
]

describe('la partición de la Bandeja del día', () => {
  it('es exhaustiva: las 32 combinaciones de hechos caen en un bucket conocido', () => {
    const combos = allFactCombinations()
    expect(combos).toHaveLength(32)

    for (const facts of combos) {
      const bucket = assignInboxBucket(facts)
      expect(
        ALL_BUCKET_IDS,
        `sin grupo para ${JSON.stringify(facts)}`,
      ).toContain(bucket)
    }
  })

  it('es mutuamente excluyente: cada vehículo aparece en exactamente un bucket', () => {
    // Un universo sintético con TODAS las combinaciones, tres veces cada una,
    // para que ningún bucket quede vacío por casualidad del muestreo.
    const universe = allFactCombinations().flatMap((facts, i) =>
      [0, 1, 2].map((k) => vehicle(`${i}-${k}`, facts)),
    )

    const seen = new Map<string, InboxBucketId[]>()
    for (const v of universe) {
      const bucket = assignInboxBucket(v)
      seen.set(v.vehicleId, [...(seen.get(v.vehicleId) ?? []), bucket])
    }

    // Ningún vehículo en dos grupos...
    for (const [id, buckets] of seen) {
      expect(buckets, `${id} cayó en ${buckets.length} grupos`).toHaveLength(1)
    }

    // ...y ninguno que debería estar y no está: los seis conjuntos suman el
    // universo entero y no comparten un solo id.
    const byBucket = new Map<InboxBucketId, Set<string>>(
      ALL_BUCKET_IDS.map((id) => [id, new Set<string>()]),
    )
    for (const v of universe) {
      byBucket.get(assignInboxBucket(v))?.add(v.vehicleId)
    }

    const sizes = ALL_BUCKET_IDS.map((id) => byBucket.get(id)?.size ?? 0)
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(universe.length)

    for (const a of ALL_BUCKET_IDS) {
      for (const b of ALL_BUCKET_IDS) {
        if (a === b) {
          continue
        }
        const setA = byBucket.get(a)
        const setB = byBucket.get(b)
        const overlap = [...(setA ?? [])].filter((id) => setB?.has(id))
        expect(overlap, `${a} y ${b} comparten ids`).toHaveLength(0)
      }
    }
  })

  it('los conteos de los cuatro grupos visibles cierran con el alcance', () => {
    const counts = emptyInboxCounts()
    const universe = allFactCombinations().map((facts, i) =>
      vehicle(String(i), facts),
    )
    for (const v of universe) {
      counts[assignInboxBucket(v)] += 1
    }

    const view = buildInboxGroups({ rows: universe, counts, today: TODAY })

    expect(view.scopeTotal).toBe(universe.length)
    expect(view.visibleTotal + view.outOfChain + view.nothingPending).toBe(
      view.scopeTotal,
    )
    expect(view.groups.reduce((n, g) => n + g.total, 0)).toBe(view.visibleTotal)
    // Los cuatro visibles del prototipo, en su orden.
    expect(view.groups.map((g) => g.id)).toEqual([
      'bloqueado',
      'vencido-aduana',
      'embarque-por-cerrar',
      'listo-para-avanzar',
    ])
  })
})

describe('la regla de precedencia', () => {
  const base: InboxFacts = {
    inChain: true,
    hasNextPhase: true,
    isBlocked: false,
    customsOverdue: false,
    shipmentPending: false,
  }

  it('bloqueado le gana a vencido en aduana', () => {
    expect(
      assignInboxBucket({ ...base, isBlocked: true, customsOverdue: true }),
    ).toBe('bloqueado')
  })

  it('bloqueado le gana a embarque por cerrar', () => {
    expect(
      assignInboxBucket({ ...base, isBlocked: true, shipmentPending: true }),
    ).toBe('bloqueado')
  })

  it('vencido en aduana le gana a embarque por cerrar', () => {
    expect(
      assignInboxBucket({
        ...base,
        customsOverdue: true,
        shipmentPending: true,
      }),
    ).toBe('vencido-aduana')
  })

  it('embarque por cerrar le gana a listo para avanzar', () => {
    expect(assignInboxBucket({ ...base, shipmentPending: true })).toBe(
      'embarque-por-cerrar',
    )
  })

  it('vive en un solo lugar: el orden del array ES la precedencia', () => {
    // Si alguien reordena INBOX_BUCKETS, este test cae antes que la pantalla.
    expect(INBOX_BUCKETS.map((b) => b.id)).toEqual(ALL_BUCKET_IDS)
    expect(VISIBLE_INBOX_BUCKETS.map((b) => b.id)).toEqual([
      'bloqueado',
      'vencido-aduana',
      'embarque-por-cerrar',
      'listo-para-avanzar',
    ])
  })
})

describe('los casos no felices', () => {
  it('una fase jubilada no entra a ningún grupo visible, tenga lo que tenga (§E.1)', () => {
    for (const customsOverdue of [false, true]) {
      for (const shipmentPending of [false, true]) {
        expect(
          assignInboxBucket({
            inChain: false,
            hasNextPhase: false,
            isBlocked: false,
            customsOverdue,
            shipmentPending,
          }),
        ).toBe('fuera-de-la-cadena')
      }
    }
  })

  it('sin destino y sin vencimiento cae en el bucket silencioso, no en «listo»', () => {
    expect(
      assignInboxBucket({
        inChain: true,
        hasNextPhase: false,
        isBlocked: false,
        customsOverdue: false,
        shipmentPending: false,
      }),
    ).toBe('sin-pendientes')
  })

  it('los 5 requisitos NO bloqueantes de G3 no pueden mandar a nadie a «bloqueado»', () => {
    // Un vehículo al que le faltan los cinco esperados de G3 llega con
    // `isBlocked: false`, porque el hecho se deriva solo de `is_blocking`.
    const v = vehicle(
      'g3',
      {
        inChain: true,
        hasNextPhase: true,
        isBlocked: false,
        customsOverdue: false,
        shipmentPending: false,
      },
      { missingBlockingDocs: [] },
    )
    expect(assignInboxBucket(v)).toBe('listo-para-avanzar')

    const counts = emptyInboxCounts()
    counts['listo-para-avanzar'] = 1
    const view = buildInboxGroups({ rows: [v], counts, today: TODAY })
    expect(view.groups[0]?.total).toBe(0)
    expect(view.groups[0]?.rows).toHaveLength(0)
  })

  it('la bandeja vacía sigue siendo una respuesta: el alcance no desaparece', () => {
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
  it('pluraliza los documentos que faltan, que computeTransitionBlock no hace', () => {
    expect(missingDocsLabel(['Título de propiedad'])).toBe(
      'Falta Título de propiedad',
    )
    expect(missingDocsLabel(['MIC/DTA', 'DUI'])).toBe('Faltan MIC/DTA y DUI')
    expect(missingDocsLabel(['A', 'B', 'C'])).toBe('Faltan A, B y C')
    expect(missingDocsLabel([])).toBe('')
  })

  it('el botón del grupo bloqueado no elige un documento cuando falta más de uno', () => {
    expect(uploadLabel(['Bill of Lading'])).toBe('Subir Bill of Lading')
    expect(uploadLabel(['MIC/DTA', 'DUI'])).toBe('Subir documentos')
  })

  it('cada grupo redacta su propia columna «qué falta»', () => {
    const counts = emptyInboxCounts()
    const rows = [
      vehicle('b', {
        inChain: true,
        hasNextPhase: true,
        isBlocked: true,
        customsOverdue: false,
        shipmentPending: false,
      }),
      vehicle('a', {
        inChain: true,
        hasNextPhase: true,
        isBlocked: false,
        customsOverdue: true,
        shipmentPending: false,
      }),
      vehicle('e', {
        inChain: true,
        hasNextPhase: true,
        isBlocked: false,
        customsOverdue: false,
        shipmentPending: true,
      }),
      vehicle('l', {
        inChain: true,
        hasNextPhase: true,
        isBlocked: false,
        customsOverdue: false,
        shipmentPending: false,
      }),
    ]
    const view = buildInboxGroups({ rows, counts, today: TODAY })
    const falta = view.groups.map((g) => g.rows[0]?.falta)

    expect(falta[0]).toBe('Falta Título de propiedad')
    expect(falta[1]).toBe('DUI 2026-C-105012 · vencido hace 30 d')
    expect(falta[2]).toBe('MSCU-2026-0468 · arribó hace 21 d, sin confirmar')
    expect(falta[3]).toBe('Pasa a Embarcado (naviera)')
  })

  it('«vence hoy» no se redacta como vencido hace 0 días', () => {
    const counts = emptyInboxCounts()
    const row = vehicle(
      'hoy',
      {
        inChain: true,
        hasNextPhase: true,
        isBlocked: false,
        customsOverdue: true,
        shipmentPending: false,
      },
      { customsTaxDueDate: TODAY },
    )
    const view = buildInboxGroups({ rows: [row], counts, today: TODAY })
    expect(view.groups[1]?.rows[0]?.falta).toBe('DUI 2026-C-105012 · vence hoy')
  })

  it('solo el grupo «listo para avanzar» lleva una action; el resto navega', () => {
    const counts = emptyInboxCounts()
    const rows = [
      vehicle('b', {
        inChain: true,
        hasNextPhase: true,
        isBlocked: true,
        customsOverdue: false,
        shipmentPending: false,
      }),
      vehicle('a', {
        inChain: true,
        hasNextPhase: true,
        isBlocked: false,
        customsOverdue: true,
        shipmentPending: false,
      }),
      vehicle('e', {
        inChain: true,
        hasNextPhase: true,
        isBlocked: false,
        customsOverdue: false,
        shipmentPending: true,
      }),
      vehicle('l', {
        inChain: true,
        hasNextPhase: true,
        isBlocked: false,
        customsOverdue: false,
        shipmentPending: false,
      }),
    ]
    const view = buildInboxGroups({ rows, counts, today: TODAY })
    expect(view.groups.map((g) => g.rows[0]?.action.kind)).toEqual([
      'upload',
      'link',
      'link',
      'advance',
    ])
  })
})
