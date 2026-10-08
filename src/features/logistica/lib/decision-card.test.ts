import { describe, expect, it } from 'vitest'
import type { VehicleState } from '@/types/database'
import { buildDecisionCard } from './decision-card'
import { approvedDocumentCounts } from './document-progress'
import type { PhaseRequirement } from './vehicle-journey'

function state(
  id: string,
  overrides: Partial<VehicleState> = {},
): VehicleState {
  return {
    id,
    name: id,
    description: null,
    color: '#111111',
    icon: null,
    is_initial: false,
    is_final: false,
    allowed_roles: [],
    sort_order: 30,
    created_by: 'u',
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    is_active: true,
    is_logistics_phase: true,
    stale_after_days: null,
    is_public_listing: false,
    is_client_visible: false,
    client_label: null,
    client_description: null,
    ...overrides,
  } as VehicleState
}

const nacionalizacion = state('nacionalizacion', {
  name: 'En nacionalización (aduana Bolivia)',
})

const REQS: PhaseRequirement[] = [
  {
    documentTypeId: 'mic',
    documentTypeName: 'MIC/DTA',
    isBlocking: true,
    minFiles: 1,
    maxFiles: 1,
  },
  {
    documentTypeId: 'dui',
    documentTypeName: 'DUI',
    isBlocking: true,
    minFiles: 1,
    maxFiles: 1,
  },
  {
    documentTypeId: 'ruat',
    documentTypeName: 'RUAT',
    isBlocking: false,
    minFiles: 1,
    maxFiles: 1,
  },
]

describe('buildDecisionCard', () => {
  it('sin destino, lo dice y no lista requisitos', () => {
    const card = buildDecisionCard({
      target: null,
      requirementsByDestination: REQS,
      approvedCounts: new Map(),
    })
    expect(card.target).toBeNull()
    expect(card.rows).toEqual([])
    expect(card.title).toMatch(/no hay una fase siguiente/i)
  })

  it('nombra lo que falta, solo bloqueantes, ordenado por nombre', () => {
    const card = buildDecisionCard({
      target: nacionalizacion,
      requirementsByDestination: REQS,
      approvedCounts: new Map(),
    })
    expect(card.title).toBe(
      'Falta DUI y MIC/DTA para entrar a En nacionalización (aduana Bolivia)',
    )
    expect(card.rows.map((r) => r.requirement.documentTypeId)).toEqual([
      'dui',
      'mic',
    ])
    expect(card.rows.every((r) => r.blocking)).toBe(true)
  })

  it('un aprobado se tagea SUBIDO (blocking: false), no desaparece de la lista', () => {
    const card = buildDecisionCard({
      target: nacionalizacion,
      requirementsByDestination: REQS,
      approvedCounts: new Map([['mic', 1]]),
    })
    const mic = card.rows.find((r) => r.requirement.documentTypeId === 'mic')
    const dui = card.rows.find((r) => r.requirement.documentTypeId === 'dui')
    expect(mic?.blocking).toBe(false)
    expect(dui?.blocking).toBe(true)
    expect(card.title).toBe(
      'Falta DUI para entrar a En nacionalización (aduana Bolivia)',
    )
  })

  it('todo aprobado: nada frena, y lo dice sin alarma', () => {
    const card = buildDecisionCard({
      target: nacionalizacion,
      requirementsByDestination: REQS,
      approvedCounts: new Map([
        ['mic', 1],
        ['dui', 1],
      ]),
    })
    expect(card.title).toBe(
      'Nada frena el paso a En nacionalización (aduana Bolivia)',
    )
    expect(card.rows.every((r) => !r.blocking)).toBe(true)
  })

  it('nunca lista un requisito no bloqueante (esperado)', () => {
    const card = buildDecisionCard({
      target: nacionalizacion,
      requirementsByDestination: REQS,
      approvedCounts: new Map(),
    })
    expect(card.rows.some((r) => r.requirement.documentTypeId === 'ruat')).toBe(
      false,
    )
  })

  describe('datos y esperas que faltan (otherMissing)', () => {
    const WAIT = 'Repuestos en «Instalado» (llegaron 2 de 3)'

    it('con un documento aprobado y una espera sin cumplir NO dice «nada frena»', () => {
      const card = buildDecisionCard({
        target: nacionalizacion,
        requirementsByDestination: REQS,
        approvedCounts: new Map([
          ['mic', 1],
          ['dui', 1],
        ]),
        otherMissing: [WAIT],
      })
      expect(card.title).toBe(
        `Falta ${WAIT} para entrar a En nacionalización (aduana Bolivia)`,
      )
      expect(card.otherMissing).toEqual([WAIT])
      expect(card.rows.every((r) => !r.blocking)).toBe(true)
    })

    it('documentos primero, después datos y esperas: el orden del mensaje de la base', () => {
      const card = buildDecisionCard({
        target: nacionalizacion,
        requirementsByDestination: REQS,
        approvedCounts: new Map([['dui', 1]]),
        otherMissing: ['Naviera', WAIT],
      })
      expect(card.title).toBe(
        `Falta MIC/DTA, Naviera y ${WAIT} para entrar a En nacionalización (aduana Bolivia)`,
      )
    })

    it('el subtítulo dice que un dato o una espera no se resuelve subiendo un documento', () => {
      const only = buildDecisionCard({
        target: nacionalizacion,
        requirementsByDestination: REQS,
        approvedCounts: new Map([
          ['mic', 1],
          ['dui', 1],
        ]),
        otherMissing: ['Naviera'],
      })
      expect(only.subtitle).toMatch(/no se resuelve subiendo un documento/)
      const both = buildDecisionCard({
        target: nacionalizacion,
        requirementsByDestination: REQS,
        approvedCounts: new Map(),
        otherMissing: ['Naviera'],
      })
      expect(both.subtitle).toMatch(/documentos, datos y esperas/)
    })

    it('sin otherMissing la tarjeta es exactamente la de siempre, palabra por palabra', () => {
      const card = buildDecisionCard({
        target: nacionalizacion,
        requirementsByDestination: REQS,
        approvedCounts: new Map(),
      })
      expect(card.title).toBe(
        'Falta DUI y MIC/DTA para entrar a En nacionalización (aduana Bolivia)',
      )
      expect(card.subtitle).toBe(
        'Son los documentos que pide En nacionalización (aduana Bolivia) — la fase destino, no la actual. Sin ellos, el servidor rechaza el movimiento.',
      )
      expect(card.otherMissing).toEqual([])
      const done = buildDecisionCard({
        target: nacionalizacion,
        requirementsByDestination: REQS,
        approvedCounts: new Map([
          ['mic', 1],
          ['dui', 1],
        ]),
      })
      expect(done.title).toBe(
        'Nada frena el paso a En nacionalización (aduana Bolivia)',
      )
    })

    it('sin destino no hay nada que listar', () => {
      const card = buildDecisionCard({
        target: null,
        requirementsByDestination: REQS,
        approvedCounts: new Map(),
        otherMissing: [WAIT],
      })
      expect(card.otherMissing).toEqual([])
    })
  })
})

describe('buildDecisionCard — cantidad de archivos', () => {
  const doc = (typeId: string, status: string) => ({
    document_type_id: typeId,
    status,
    expires_on: null,
  })

  function cardFor(
    requirement: Pick<PhaseRequirement, 'minFiles' | 'maxFiles'>,
    documents: {
      document_type_id: string
      status: string
      expires_on: string | null
    }[],
  ) {
    return buildDecisionCard({
      target: nacionalizacion,
      requirementsByDestination: [
        {
          documentTypeId: 'fotos',
          documentTypeName: 'Fotos',
          isBlocking: true,
          ...requirement,
        },
      ],
      approvedCounts: approvedDocumentCounts(documents),
    })
  }

  it('sin tope con 3 aprobados no frena', () => {
    const card = cardFor({ minFiles: 1, maxFiles: null }, [
      doc('fotos', 'approved'),
      doc('fotos', 'approved'),
      doc('fotos', 'approved'),
    ])
    expect(card.rows[0]?.blocking).toBe(false)
    expect(card.title).toBe(
      'Nada frena el paso a En nacionalización (aduana Bolivia)',
    )
  })

  it('mín 2 con 1 aprobado + 1 en revisión frena: subido-sin-aprobar no cuenta', () => {
    const card = cardFor({ minFiles: 2, maxFiles: 4 }, [
      doc('fotos', 'approved'),
      doc('fotos', 'uploaded'),
    ])
    expect(card.rows[0]?.blocking).toBe(true)
    expect(card.title).toBe(
      'Falta Fotos para entrar a En nacionalización (aduana Bolivia)',
    )
  })

  it('mín 2 con 2 aprobados y uno rechazado de más, no frena', () => {
    const card = cardFor({ minFiles: 2, maxFiles: 4 }, [
      doc('fotos', 'approved'),
      doc('fotos', 'rejected'),
      doc('fotos', 'approved'),
    ])
    expect(card.rows[0]?.blocking).toBe(false)
  })

  it('con tope, pasarse también frena (la base dice «hay 3, máx. 2»)', () => {
    const card = cardFor({ minFiles: 1, maxFiles: 2 }, [
      doc('fotos', 'approved'),
      doc('fotos', 'approved'),
      doc('fotos', 'approved'),
    ])
    expect(card.rows[0]?.blocking).toBe(true)
  })
})
