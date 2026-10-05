import { describe, expect, it } from 'vitest'
import { offeredTargetStates, reachableTargets } from './phase-targets'

const T = [
  { from_state_id: 'a', to_state_id: 'b' },
  { from_state_id: 'a', to_state_id: 'c' },
  { from_state_id: 'b', to_state_id: 'c' },
  { from_state_id: 'c', to_state_id: 'd' },
]

describe('reachableTargets', () => {
  it('las salidas directas de la fase de la entidad, no las alcanzables en varios pasos', () => {
    expect([...reachableTargets(['a'], T)].sort()).toEqual(['b', 'c'])
  })

  it('con entidades en dos fases ofrece la unión de sus salidas', () => {
    expect([...reachableTargets(['a', 'c'], T)].sort()).toEqual(['b', 'c', 'd'])
  })

  it('una fase sin salidas, o ninguna entidad, no ofrece nada', () => {
    expect(reachableTargets(['d'], T).size).toBe(0)
    expect(reachableTargets([], T).size).toBe(0)
  })
})

describe('offeredTargetStates', () => {
  const STATES = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
    { id: 'd', name: 'D' },
  ]

  it('filtra la lista de fases y conserva su orden', () => {
    expect(offeredTargetStates(STATES, ['a'], T).map((s) => s.id)).toEqual([
      'b',
      'c',
    ])
    expect(offeredTargetStates(STATES, ['c', 'a'], T).map((s) => s.id)).toEqual(
      ['b', 'c', 'd'],
    )
  })

  it('una fase que el grafo no alcanza no se ofrece aunque esté activa', () => {
    expect(offeredTargetStates(STATES, ['b'], T).map((s) => s.id)).toEqual([
      'c',
    ])
  })
})
