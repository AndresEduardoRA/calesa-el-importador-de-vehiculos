import { describe, expect, it } from 'vitest'

import { flowWaitsEvaluationProbe } from '../../../../test/sql-parity/catalog'
import {
  toProjectWait,
  waitsForNextPhases,
  type ProjectWait,
  type ProjectWaitRow,
} from './item-documents'
import type { PartTransition, PedidoState } from '../types'

/**
 * La espera de un repuesto a SU vehículo (E2 de `docs/DECISIONES.md` › «Flujos por origen»), del lado de
 * Repuestos: `toProjectWait` es lo que dibuja el drawer («Cumplida» / «Frena») y
 * `change_part_item_state` es lo que decide al mover. Contra la sonda de la base: para cada
 * proyecto vinculado, el repuesto entró **si y sólo si** el espejo dice «cumplida»; y los
 * proyectos que no devuelven fila —externo, venta suelta, vehículo en la papelera— entraron
 * también (la espera no aplica).
 */

const probe = flowWaitsEvaluationProbe()

const rows = probe.readers.partProjectWaits.owner as {
  project: string
  status: string
  is_blocking: boolean
  label: string
}[]

const PREFIX = 'Sonda E2 proyecto '

describe('toProjectWait: cumple con arrived o passed, nunca con ended ni pending', () => {
  const base = { state_id: 's', is_blocking: true, label: 'x' }
  it.each([
    ['arrived', true],
    ['passed', true],
    ['ended', false],
    ['pending', false],
  ])('%s → met = %s', (status, met) => {
    expect(toProjectWait({ ...base, status }).met).toBe(met)
  })
})

describe('el espejo dice «cumplida» si y sólo si la base dejó mover al repuesto', () => {
  it('cubre cada caso que devolvió fila', () => {
    expect(rows.length).toBeGreaterThanOrEqual(7)
    for (const r of rows) {
      const label = r.project.slice(PREFIX.length)
      const db = probe.partMoves.byCase[label]
      expect(db, `sin caso para «${label}»`).toBeDefined()
      const wait = toProjectWait({
        state_id: 'listo',
        is_blocking: r.is_blocking,
        status: r.status,
        label: r.label,
      } satisfies ProjectWaitRow)
      expect(db!.sqlstate == null, `${label}: met=${wait.met}`).toBe(wait.met)
      if (!wait.met) {
        // El motivo del espejo es el que la base puso en su mensaje (lo redactó ella).
        expect(db!.message).toBe(
          `Faltan esperas obligatorias para "Sonda E2 P listo": ${wait.label}`,
        )
      }
    }
  })

  it('un proyecto sin fila (externo, venta suelta, vehículo en la papelera) también entró: no aplica', () => {
    const withRow = new Set(rows.map((r) => r.project.slice(PREFIX.length)))
    for (const label of [
      'proyecto externo',
      'venta suelta',
      'vehículo en la papelera',
    ]) {
      expect(withRow.has(label), label).toBe(false)
      expect(probe.partMoves.byCase[label]!.sqlstate, label).toBeNull()
    }
  })
})

describe('waitsForNextPhases', () => {
  const states: PedidoState[] = [
    {
      id: 'a',
      name: 'A',
      color: '#000',
      isActive: true,
      isFinal: false,
      isInitial: true,
      allowsContainerAssignment: true,
    },
    {
      id: 'b',
      name: 'B',
      color: '#000',
      isActive: true,
      isFinal: false,
      isInitial: false,
      allowsContainerAssignment: true,
    },
    {
      id: 'c',
      name: 'C',
      color: '#000',
      isActive: false,
      isFinal: false,
      isInitial: false,
      allowsContainerAssignment: true,
    },
    {
      id: 'd',
      name: 'D',
      color: '#000',
      isActive: true,
      isFinal: false,
      isInitial: false,
      allowsContainerAssignment: true,
    },
  ]
  const transitions: PartTransition[] = [
    { fromStateId: 'a', toStateId: 'b' },
    { fromStateId: 'a', toStateId: 'c' },
    { fromStateId: 'a', toStateId: 'd' },
    { fromStateId: 'b', toStateId: 'd' },
  ]
  const wait = (over: Partial<ProjectWait>): ProjectWait => ({
    stateId: 'b',
    isBlocking: true,
    met: false,
    label: 'Vehículo en «En patio»',
    ...over,
  })

  it('agrupa por fase destino alcanzable y activa, y deja afuera las que no esperan nada', () => {
    const groups = waitsForNextPhases('a', states, transitions, [
      wait({}),
      wait({ stateId: 'c', label: 'de una fase inactiva' }),
      wait({ stateId: 'z', label: 'de una fase que no es alcanzable' }),
    ])
    expect(groups.map((g) => g.state.id)).toEqual(['b'])
    expect(groups[0]!.waits.map((w) => w.label)).toEqual([
      'Vehículo en «En patio»',
    ])
  })

  it('las que frenan primero, y una cumplida o que sólo avisa después', () => {
    const groups = waitsForNextPhases('a', states, transitions, [
      wait({ label: 'cumplida', met: true }),
      wait({ label: 'solo avisa', isBlocking: false }),
      wait({ label: 'frena' }),
    ])
    expect(groups[0]!.waits.map((w) => w.label)).toEqual([
      'frena',
      'cumplida',
      'solo avisa',
    ])
  })

  it('sin esperas no hay grupos', () => {
    expect(waitsForNextPhases('a', states, transitions, [])).toEqual([])
  })
})
