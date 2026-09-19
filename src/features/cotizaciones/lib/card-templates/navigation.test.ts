import { describe, expect, it } from 'vitest'
import type { NodeAddress } from './address'
import { layoutOf } from './layout'
import {
  blockOutline,
  columnOutline,
  enterAddress,
  levelOfAddress,
  moveBlock,
  moveCellSpatially,
  moveColumn,
  moveRow,
  rowsOfBlock,
} from './navigation'
import {
  blankItemRow,
  makeGroup,
  minimalCardDefinition,
  textCell,
} from './test-fixtures'

describe('levelOfAddress', () => {
  it('mapea cada kind al nivel de §6', () => {
    expect(levelOfAddress({ kind: 'card' })).toBe('summary')
    expect(levelOfAddress({ kind: 'column', columnId: 'label' })).toBe('column')
    expect(levelOfAddress({ kind: 'section', section: 'header' })).toBe('group')
    expect(levelOfAddress({ kind: 'group', groupId: 'a' })).toBe('group')
    expect(
      levelOfAddress({ kind: 'fixed-row', section: 'header', rowId: 'a' }),
    ).toBe('row')
    expect(levelOfAddress({ kind: 'item-row', groupId: 'a', rowId: 'r' })).toBe(
      'row',
    )
    expect(
      levelOfAddress({
        kind: 'fixed-cell',
        section: 'header',
        rowId: 'a',
        index: 0,
      }),
    ).toBe('cell')
    expect(
      levelOfAddress({
        kind: 'item-cell',
        groupId: 'a',
        rowId: 'r',
        columnId: 'x',
      }),
    ).toBe('cell')
    expect(levelOfAddress({ kind: 'role', styleId: 'body' })).toBe('cell')
  })
})

describe('blockOutline / moveBlock', () => {
  it('recorre encabezado, cada grupo (incluidos vacíos), totales y pie en orden', () => {
    const definition = minimalCardDefinition({
      groups: [makeGroup('a'), makeGroup('b', [blankItemRow('r', ['label'])])],
    })
    expect(blockOutline(definition)).toEqual([
      { kind: 'section', section: 'header' },
      { kind: 'group', groupId: 'a' },
      { kind: 'group', groupId: 'b' },
      { kind: 'section', section: 'totals' },
      { kind: 'section', section: 'footer' },
    ])
  })

  it('moveBlock avanza y retrocede, sin dar la vuelta en los extremos', () => {
    const definition = minimalCardDefinition({ groups: [makeGroup('a')] })
    const header: NodeAddress = { kind: 'section', section: 'header' }
    const group: NodeAddress = { kind: 'group', groupId: 'a' }
    expect(moveBlock(definition, header, 'down')).toEqual(group)
    expect(moveBlock(definition, header, 'up')).toBeUndefined()
    const footer: NodeAddress = { kind: 'section', section: 'footer' }
    expect(moveBlock(definition, footer, 'down')).toBeUndefined()
  })
})

describe('rowsOfBlock / moveRow', () => {
  it('incluye filas ocultas (no filtra por contexto: no lo recibe)', () => {
    const definition = minimalCardDefinition({
      groups: [
        makeGroup('a', [
          blankItemRow('r1', ['label']),
          blankItemRow('r2', ['label']),
        ]),
      ],
    })
    const group: NodeAddress = { kind: 'group', groupId: 'a' }
    expect(rowsOfBlock(definition, group)).toEqual([
      { kind: 'item-row', groupId: 'a', rowId: 'r1' },
      { kind: 'item-row', groupId: 'a', rowId: 'r2' },
    ])
  })

  it('moveRow se mueve dentro del bloque de la fila actual, sin cruzar a otro', () => {
    const definition = minimalCardDefinition({
      groups: [
        makeGroup('a', [blankItemRow('r1', ['label'])]),
        makeGroup('b', [blankItemRow('r2', ['label'])]),
      ],
    })
    const r1: NodeAddress = { kind: 'item-row', groupId: 'a', rowId: 'r1' }
    expect(moveRow(definition, r1, 'down')).toBeUndefined() // única fila de "a"
  })
})

describe('columnOutline / moveColumn', () => {
  it('avanza y retrocede entre columnas', () => {
    const definition = minimalCardDefinition()
    const label: NodeAddress = { kind: 'column', columnId: 'label' }
    expect(columnOutline(definition)).toEqual([
      label,
      { kind: 'column', columnId: 'value' },
    ])
    expect(moveColumn(definition, label, 'right')).toEqual({
      kind: 'column',
      columnId: 'value',
    })
    expect(moveColumn(definition, label, 'left')).toBeUndefined()
  })
})

describe('enterAddress', () => {
  const definition = minimalCardDefinition({
    header: [{ id: 'a', cells: [textCell('x'), textCell('y')] }],
    groups: [makeGroup('pago', [blankItemRow('r1', ['label', 'value'])])],
  })
  const context = {}
  const layout = layoutOf(definition, context)

  it('desde el resumen, la primera celda de toda la tarjeta', () => {
    expect(enterAddress(definition, layout, { kind: 'card' })).toEqual({
      kind: 'fixed-cell',
      section: 'header',
      rowId: 'a',
      index: 0,
    })
  })

  it('desde un bloque, la primera celda de su primera fila', () => {
    expect(
      enterAddress(definition, layout, { kind: 'group', groupId: 'pago' }),
    ).toEqual({
      kind: 'item-cell',
      groupId: 'pago',
      rowId: 'r1',
      columnId: 'label',
    })
  })

  it('desde una fila, su primera celda', () => {
    expect(
      enterAddress(definition, layout, {
        kind: 'fixed-row',
        section: 'header',
        rowId: 'a',
      }),
    ).toEqual({ kind: 'fixed-cell', section: 'header', rowId: 'a', index: 0 })
  })

  it('desde una columna, la primera celda de ítem de esa columna', () => {
    expect(
      enterAddress(definition, layout, { kind: 'column', columnId: 'value' }),
    ).toEqual({
      kind: 'item-cell',
      groupId: 'pago',
      rowId: 'r1',
      columnId: 'value',
    })
  })

  it('un bloque sin filas no tiene a dónde bajar', () => {
    expect(
      enterAddress(definition, layout, { kind: 'section', section: 'footer' }),
    ).toBeUndefined()
  })
})

describe('moveCellSpatially', () => {
  it('izquierda/derecha dentro de la misma fila', () => {
    const definition = minimalCardDefinition({
      header: [{ id: 'a', cells: [textCell('x'), textCell('y')] }],
    })
    const layout = layoutOf(definition, {})
    const first: NodeAddress = {
      kind: 'fixed-cell',
      section: 'header',
      rowId: 'a',
      index: 0,
    }
    const second: NodeAddress = {
      kind: 'fixed-cell',
      section: 'header',
      rowId: 'a',
      index: 1,
    }
    expect(moveCellSpatially(layout, first, 'right')).toEqual(second)
    expect(moveCellSpatially(layout, first, 'left')).toBeUndefined()
  })

  it('arriba/abajo busca la celda cuyo rango de columnas contiene la actual', () => {
    // Fila 0: una celda que ocupa las dos columnas. Fila 1: dos celdas, una
    // por columna. Pararse en la de "value" (columna 1) y subir tiene que
    // encontrar la única celda de la fila 0 (que cubre esa columna también).
    const definition = minimalCardDefinition({
      header: [
        { id: 'wide', cells: [textCell('ancha', 'all')] },
        {
          id: 'split',
          cells: [
            textCell('x', ['label', 'label']),
            textCell('y', ['value', 'value']),
          ],
        },
      ],
    })
    const layout = layoutOf(definition, {})
    const valueCell: NodeAddress = {
      kind: 'fixed-cell',
      section: 'header',
      rowId: 'split',
      index: 1,
    }
    expect(moveCellSpatially(layout, valueCell, 'up')).toEqual({
      kind: 'fixed-cell',
      section: 'header',
      rowId: 'wide',
      index: 0,
    })
  })

  it('se recorta al extremo cuando la fila vecina es más angosta ahí', () => {
    const definition = minimalCardDefinition({
      header: [
        {
          id: 'split',
          cells: [
            textCell('x', ['label', 'label']),
            textCell('y', ['value', 'value']),
          ],
        },
        { id: 'narrow', cells: [textCell('z', ['label', 'label'])] },
      ],
    })
    const layout = layoutOf(definition, {})
    const valueCell: NodeAddress = {
      kind: 'fixed-cell',
      section: 'header',
      rowId: 'split',
      index: 1,
    }
    expect(moveCellSpatially(layout, valueCell, 'down')).toEqual({
      kind: 'fixed-cell',
      section: 'header',
      rowId: 'narrow',
      index: 0,
    })
  })

  it('sin fila vecina, no se mueve', () => {
    const definition = minimalCardDefinition({
      header: [{ id: 'a', cells: [textCell('x')] }],
    })
    const layout = layoutOf(definition, {})
    const only: NodeAddress = {
      kind: 'fixed-cell',
      section: 'header',
      rowId: 'a',
      index: 0,
    }
    expect(moveCellSpatially(layout, only, 'up')).toBeUndefined()
    expect(moveCellSpatially(layout, only, 'down')).toBeUndefined()
  })
})
