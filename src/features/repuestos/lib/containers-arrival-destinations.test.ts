import { describe, expect, it } from 'vitest'
import {
  NO_ARRIVAL_DESTINATIONS,
  arrivalDestinations,
  canConfirmArrival,
  buildContainerPlan,
} from './containers'

/**
 * «Marcar llegó» de `/repuestos/contenedores` ofrece sólo las fases a las que el grafo deja ir
 * desde las fases de los repuestos marcados (la unión), y sólo activas
 * (docs/auditoria-coherencia.md, §1.b).
 */

const state = (id: string, isActive = true) => ({
  id,
  name: id.toUpperCase(),
  isActive,
})
// En el orden del flujo.
const STATES = [
  state('a'),
  state('b'),
  state('c'),
  state('d', false),
  state('e'),
]
const GRAPH = [
  { fromStateId: 'a', toStateId: 'b' },
  { fromStateId: 'a', toStateId: 'd' },
  { fromStateId: 'b', toStateId: 'c' },
  { fromStateId: 'c', toStateId: 'e' },
]

const ids = (list: { id: string }[]) => list.map((s) => s.id)

describe('arrivalDestinations', () => {
  it('sólo lo que el grafo deja desde la fase de los repuestos, no todas las activas', () => {
    expect(ids(arrivalDestinations(STATES, ['b'], GRAPH))).toEqual(['c'])
  })

  it('la unión: con repuestos en dos fases ofrece lo que cualquiera de las dos alcanza, en el orden del flujo', () => {
    expect(ids(arrivalDestinations(STATES, ['c', 'a'], GRAPH))).toEqual([
      'b',
      'e',
    ])
  })

  it('una fase repetida no duplica destinos', () => {
    expect(ids(arrivalDestinations(STATES, ['a', 'a', 'a'], GRAPH))).toEqual([
      'b',
    ])
  })

  it('sólo fases activas: un destino jubilado no se ofrece aunque el grafo lo tenga', () => {
    expect(ids(arrivalDestinations(STATES, ['a'], GRAPH))).not.toContain('d')
  })

  it('si el grafo no deja ir a ningún lado, no hay destinos', () => {
    expect(arrivalDestinations(STATES, ['e'], GRAPH)).toEqual([])
  })

  it('sin repuestos marcados no hay desde dónde ir', () => {
    expect(arrivalDestinations(STATES, [], GRAPH)).toEqual([])
  })

  it('sin transiciones no hay destinos', () => {
    expect(arrivalDestinations(STATES, ['a', 'b'], [])).toEqual([])
  })
})

describe('el aviso y la confirmación', () => {
  it('el aviso dice que desde esas fases el flujo no deja ir a ninguna', () => {
    expect(NO_ARRIVAL_DESTINATIONS).toContain(
      'Desde las fases de estos repuestos el flujo no deja ir a ninguna fase',
    )
  })

  it('sin una fase destino no se confirma (con ningún destino, la fase elegida queda vacía)', () => {
    const plan = buildContainerPlan([
      { itemId: 'i1', stateId: 'e', arrived: true, absentNote: '' },
    ])
    expect(canConfirmArrival(plan, '')).toBe(false)
  })
})
