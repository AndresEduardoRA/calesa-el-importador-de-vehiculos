import { describe, expect, it } from 'vitest'
import { computeTransitionBlock, nameTransitionBlock } from './state-transition'
import {
  groupWaitsByVehicle,
  toVehicleWaitFact,
  unmetWaitLabels,
  waitBlocks,
  type VehicleWaitFact,
  type VehicleWaitRow,
} from './vehicle-waits'

function row(over: Partial<VehicleWaitRow> = {}): VehicleWaitRow {
  return {
    vehicle_id: 'v1',
    state_id: 'entregado',
    wait_state_name: 'Instalado',
    is_blocking: true,
    total: 3,
    arrived: 2,
    ended: 0,
    pending: 1,
    label: 'Repuestos en «Instalado» (llegaron 2 de 3)',
    ...over,
  }
}

function fact(over: Partial<VehicleWaitRow> = {}): VehicleWaitFact {
  return toVehicleWaitFact(row(over))
}

describe('una espera frena sólo si es bloqueante y queda algún repuesto pendiente', () => {
  it('bloqueante con un pendiente: frena', () => {
    expect(waitBlocks(fact())).toBe(true)
  })

  it('bloqueante sin pendientes (todos llegaron o terminaron sin llegar): no frena', () => {
    expect(waitBlocks(fact({ pending: 0, arrived: 3 }))).toBe(false)
    expect(
      waitBlocks(fact({ pending: 0, arrived: 2, ended: 1, total: 3 })),
    ).toBe(false)
  })

  it('una espera que sólo avisa no frena aunque falten repuestos', () => {
    expect(waitBlocks(fact({ is_blocking: false }))).toBe(false)
  })
})

describe('unmetWaitLabels', () => {
  const waits = [
    fact({ state_id: 'entregado', label: 'B', wait_state_name: 'Z' }),
    fact({ state_id: 'entregado', label: 'A', wait_state_name: 'A' }),
    fact({ state_id: 'otra', label: 'C' }),
    fact({ state_id: 'entregado', label: 'D', is_blocking: false }),
    fact({ state_id: 'entregado', label: 'E', pending: 0 }),
  ]

  it('sólo las del destino, bloqueantes y sin cumplir, en el orden en que la base las devolvió (no se reordena)', () => {
    expect(unmetWaitLabels(waits, 'entregado')).toEqual(['B', 'A'])
  })

  it('sin esperas, o de otro destino, no hay nada', () => {
    expect(unmetWaitLabels(undefined, 'entregado')).toEqual([])
    expect(unmetWaitLabels([], 'entregado')).toEqual([])
    expect(unmetWaitLabels(waits, 'inexistente')).toEqual([])
  })
})

describe('groupWaitsByVehicle', () => {
  it('agrupa por vehículo y conserva todo lo que trae la fila, incluido el motivo de la base', () => {
    const grouped = groupWaitsByVehicle([
      row({ vehicle_id: 'a' }),
      row({ vehicle_id: 'b', label: 'otro' }),
      row({ vehicle_id: 'a', state_id: 'otra' }),
    ])
    expect([...grouped.keys()].sort()).toEqual(['a', 'b'])
    expect(grouped.get('a')).toHaveLength(2)
    expect(grouped.get('b')?.[0]).toEqual({
      stateId: 'entregado',
      waitStateName: 'Instalado',
      isBlocking: true,
      total: 3,
      arrived: 2,
      ended: 0,
      pending: 1,
      label: 'otro',
    })
  })
})

describe('computeTransitionBlock con esperas', () => {
  const transitionsFrom = new Map([['origen', new Set(['entregado'])]])
  const base = {
    fromStateId: 'origen',
    toStateId: 'entregado',
    transitionsFrom,
    requirementsByState: new Map(),
    approvedDocs: [],
  }

  it('una espera sin cumplir da el mismo «Falta: …» que un documento o un dato', () => {
    expect(computeTransitionBlock({ ...base, waits: [fact()] })).toBe(
      'Falta: Repuestos en «Instalado» (llegaron 2 de 3)',
    )
  })

  it('documentos, datos y esperas, en ese orden, separados como siempre', () => {
    expect(
      computeTransitionBlock({
        ...base,
        requirementsByState: new Map([
          [
            'entregado',
            [
              {
                document_type_id: 'dui',
                name: 'DUI',
                min_files: 1,
                max_files: null,
                allowed_mime_types: null,
              },
            ],
          ],
        ]),
        fieldRequirementsByState: new Map([
          ['entregado', [{ field_key: 'transport.carrier', label: 'Naviera' }]],
        ]),
        isFieldSet: () => false,
        waits: [fact()],
      }),
    ).toBe('Falta: DUI, Naviera, Repuestos en «Instalado» (llegaron 2 de 3)')
  })

  it('lo nombra con la fase destino en las mismas palabras que los demás', () => {
    const reason = computeTransitionBlock({ ...base, waits: [fact()] })
    expect(nameTransitionBlock(reason, 'Entregado')).toBe(
      'Falta Repuestos en «Instalado» (llegaron 2 de 3) para entrar a Entregado',
    )
  })

  it('sin esperas, o con una cumplida o que sólo avisa, el resultado es el de siempre: null', () => {
    expect(computeTransitionBlock(base)).toBeNull()
    expect(
      computeTransitionBlock({
        ...base,
        waits: [fact({ pending: 0 }), fact({ is_blocking: false, label: 'x' })],
      }),
    ).toBeNull()
  })

  it('una espera de otra fase no frena la entrada a ésta', () => {
    expect(
      computeTransitionBlock({ ...base, waits: [fact({ state_id: 'otra' })] }),
    ).toBeNull()
  })

  it('sin transición configurada manda ese motivo, no la espera (mismo orden que la base)', () => {
    expect(
      computeTransitionBlock({
        ...base,
        toStateId: 'otra',
        waits: [fact({ state_id: 'otra' })],
      }),
    ).toBe('Sin transición configurada entre esos estados.')
  })
})
