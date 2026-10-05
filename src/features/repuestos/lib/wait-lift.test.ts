import { describe, expect, it } from 'vitest'
import {
  CLOSE_LIFT_NOTE,
  STOCK_LIFT_MESSAGE,
  toWaitLiftLines,
  waitLiftSentence,
  type WaitLiftLine,
  type WaitLiftRow,
} from './wait-lift'

const row = (patch: Partial<WaitLiftRow> = {}): WaitLiftRow => ({
  entity_kind: 'vehicle',
  entity_id: 'v1',
  entity_label: 'Hilux · 12345',
  state_name: 'Embarcado',
  wait_state_name: 'Instalado',
  total: 2,
  arrived: 0,
  pending: 2,
  label: 'Esperando: 0 de 2 repuestos llegaron a «Instalado».',
  ...patch,
})

const line = (patch: Partial<WaitLiftLine> = {}): WaitLiftLine => ({
  entityKind: 'vehicle',
  entityId: 'v1',
  entityLabel: 'Hilux · 12345',
  stateName: 'Embarcado',
  waitStateName: 'Instalado',
  total: 2,
  arrived: 0,
  pending: 2,
  label: 'x',
  ...patch,
})

describe('waitLiftSentence', () => {
  it('un vehículo USA dice «al vehículo» (nunca «a el»)', () => {
    expect(waitLiftSentence(line())).toBe(
      'Destraba al vehículo Hilux · 12345, que espera «Instalado» para pasar a «Embarcado»: llegaron 0 de 2.',
    )
  })

  it('una unidad China antepone «la unidad»', () => {
    expect(
      waitLiftSentence(
        line({
          entityKind: 'china_unit',
          entityLabel: 'Hiace (Ana Pérez)',
          stateName: 'Entregado',
          waitStateName: 'Recibido',
          total: 3,
          arrived: 1,
        }),
      ),
    ).toBe(
      'Destraba a la unidad Hiace (Ana Pérez), que espera «Recibido» para pasar a «Entregado»: llegaron 1 de 3.',
    )
  })
})

describe('toWaitLiftLines', () => {
  it('pasa cada fila a una línea con los números como número', () => {
    expect(toWaitLiftLines([row()])).toEqual([line({ label: row().label })])
  })

  it('reconoce la unidad China y conserva el orden', () => {
    const lines = toWaitLiftLines([
      row({ entity_id: 'v1' }),
      row({ entity_kind: 'china_unit', entity_id: 'u1' }),
    ])
    expect(lines.map((l) => [l.entityKind, l.entityId])).toEqual([
      ['vehicle', 'v1'],
      ['china_unit', 'u1'],
    ])
  })

  it('un tipo que la base no emite se lee como vehículo antes que perder el aviso', () => {
    expect(toWaitLiftLines([row({ entity_kind: 'otra' })])[0]?.entityKind).toBe(
      'vehicle',
    )
  })

  it('sin filas no hay líneas', () => {
    expect(toWaitLiftLines([])).toEqual([])
  })
})

describe('mensajes de la confirmación', () => {
  it('los dos dicen que se destraba y que queda en la bitácora', () => {
    for (const text of [CLOSE_LIFT_NOTE, STOCK_LIFT_MESSAGE]) {
      expect(text).toContain('destraba')
      expect(text).toContain('bitácora')
    }
  })
})
