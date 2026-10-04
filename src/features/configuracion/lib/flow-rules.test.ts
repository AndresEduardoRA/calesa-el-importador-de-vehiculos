import { describe, expect, it } from 'vitest'
import {
  FLOW_RULE_META,
  FLOW_RULES,
  FLOW_RULE_UNSUPPORTED_REASON,
  FLOW_SUPPORT,
  joinPhaseNames,
  phasesMarkedFor,
  type MarkedPhase,
} from './flow-rules'
import type { FlowKind } from './flow-model'

function phase(name: string, over: Partial<MarkedPhase> = {}): MarkedPhase {
  return {
    name,
    sort_order: 0,
    is_logistics_phase: false,
    is_public_listing: false,
    is_client_visible: false,
    ...over,
  }
}

describe('phasesMarkedFor', () => {
  const states = [
    phase('Patio', { sort_order: 30, is_public_listing: true }),
    phase('Subasta', { sort_order: 10, is_public_listing: true }),
    phase('Aduana', { sort_order: 20, is_logistics_phase: true }),
  ]

  it('devuelve las fases con la marca de esa regla, en el orden de la cadena', () => {
    expect(phasesMarkedFor('public_showcase', states)).toEqual([
      'Subasta',
      'Patio',
    ])
    expect(phasesMarkedFor('logistics', states)).toEqual(['Aduana'])
    expect(phasesMarkedFor('client_portal', states)).toEqual([])
  })

  it('la demora no tiene marca que mirar: siempre vacío', () => {
    expect(phasesMarkedFor('stale_alert', states)).toEqual([])
  })
})

describe('joinPhaseNames', () => {
  it('une como lo dice la base en su mensaje de rechazo', () => {
    expect(joinPhaseNames([])).toBe('')
    expect(joinPhaseNames(['A'])).toBe('«A»')
    expect(joinPhaseNames(['A', 'B'])).toBe('«A» y «B»')
    expect(joinPhaseNames(['A', 'B', 'C'])).toBe('«A», «B» y «C»')
  })
})

describe('el motivo de lo no disponible', () => {
  it('toda regla que un flujo no soporta tiene su motivo; las soportadas, ninguno', () => {
    for (const flow of ['usa', 'china', 'parts'] as FlowKind[]) {
      for (const rule of FLOW_RULES) {
        const reason = FLOW_RULE_UNSUPPORTED_REASON[flow][rule]
        expect(reason !== '', `${flow}.${rule}`).toBe(!FLOW_SUPPORT[flow][rule])
      }
    }
  })

  it('las marcas de la meta son las columnas de vehicle_states que el trigger vigila', () => {
    expect(
      FLOW_RULES.map((r) => FLOW_RULE_META[r].mark).filter((m) => m != null),
    ).toEqual(['is_logistics_phase', 'is_public_listing', 'is_client_visible'])
  })
})
