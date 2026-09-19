import { describe, expect, it } from 'vitest'
import type { Cell } from '@/features/share/quote-card-definition'
import {
  addColumnToDefinition,
  defaultCellStyle,
  removeColumnFromDefinition,
} from './columns'
import {
  addGroup,
  addItemRow,
  itemColumnsOfGroup,
  moveGroup,
  moveGroupToIndex,
  moveItemRow,
  moveItemRowToIndex,
  removeGroup,
  removeItemRow,
  updateGroup,
  updateItemRow,
} from './groups'
import {
  MIN_COLUMN_WIDTH,
  addColumnWithLabel,
  addFixedCell,
  addFixedRow,
  addGroupAsideCell,
  addGroupWithLabel,
  addItemRowAfter,
  addPaletteColor,
  addTotalsAsideCell,
  defaultAsideCell,
  duplicateFixedRow,
  duplicateGroup,
  duplicateItemRow,
  moveFixedRow,
  moveFixedRowToIndex,
  removeCellAt,
  removeFixedCell,
  removeFixedRow,
  removeGroupAsideCell,
  removePaletteColor,
  removeTotalsAsideCell,
  resizeColumn,
  setCellContentAt,
  setCellOverrideAt,
  setCellSpanAt,
  setGridColor,
  setPaletteColor,
  setStyleWrap,
  updateColumnLabel,
  updateFixedCell,
  updateFixedRowHideWhen,
  updateGroupAsideCell,
  updateItemCell,
  updateStyle,
  updateTotalsAsideCell,
} from './edit-ops'
import {
  blankItemRow,
  makeGroup,
  minimalCardDefinition,
  textCell,
} from './test-fixtures'

// ── columns.ts (sin test hasta este commit) ────────────────────────────────

describe('columns: addColumnToDefinition', () => {
  it('resta el ancho de la columna nueva a la fuente e inserta después de afterColumnId', () => {
    const base = minimalCardDefinition()
    const next = addColumnToDefinition(base, {
      column: { id: 'exchange', label: 'TC', width: 100 },
      afterColumnId: 'label',
      widthSourceColumnId: 'value',
    })
    expect(next.columns.map((c) => c.id)).toEqual([
      'label',
      'exchange',
      'value',
    ])
    expect(next.columns.find((c) => c.id === 'value')!.width).toBe(380)
    expect(next.columns.reduce((s, c) => s + c.width, 0)).toBe(960)
  })

  it('afterColumnId null inserta al final', () => {
    const base = minimalCardDefinition()
    const next = addColumnToDefinition(base, {
      column: { id: 'exchange', label: 'TC', width: 100 },
      afterColumnId: null,
      widthSourceColumnId: 'value',
    })
    expect(next.columns.map((c) => c.id)).toEqual([
      'label',
      'value',
      'exchange',
    ])
  })

  it('agrega una celda blank por la columna nueva en cada fila de cada grupo', () => {
    const base = minimalCardDefinition({
      groups: [makeGroup('pago', [blankItemRow('r1', ['label', 'value'])])],
    })
    const next = addColumnToDefinition(base, {
      column: { id: 'exchange', label: 'TC', width: 100 },
      afterColumnId: null,
      widthSourceColumnId: 'value',
    })
    expect(next.groups[0]!.rows[0]!.cells.exchange).toEqual({
      content: { kind: 'blank' },
    })
  })

  it('crea el rol itemException con defaultCellStyle si no existe', () => {
    const base = minimalCardDefinition()
    const next = addColumnToDefinition(base, {
      column: { id: 'exchange', label: 'TC', width: 100 },
      afterColumnId: null,
      widthSourceColumnId: 'value',
    })
    expect(next.styles.itemExchange).toEqual(
      defaultCellStyle(Object.keys(base.palette)[0]!, base.grid),
    )
  })
})

describe('columns: removeColumnFromDefinition', () => {
  it('absorbe el ancho en la columna indicada y saca la celda de cada fila de ítem', () => {
    const base = minimalCardDefinition({
      groups: [makeGroup('pago', [blankItemRow('r1', ['label', 'value'])])],
    })
    const next = removeColumnFromDefinition(base, 'value', 'label')
    expect(next.columns.map((c) => c.id)).toEqual(['label'])
    expect(next.columns[0]!.width).toBe(960)
    expect(next.groups[0]!.rows[0]!.cells).not.toHaveProperty('value')
  })

  it('no hace nada si el id no existe', () => {
    const base = minimalCardDefinition()
    expect(removeColumnFromDefinition(base, 'nope', 'label')).toBe(base)
  })
})

// ── groups.ts (sin test hasta este commit) ─────────────────────────────────

describe('groups: addGroup/removeGroup/moveGroup/updateGroup', () => {
  it('addGroup nace con aside y rows vacíos', () => {
    const base = minimalCardDefinition()
    const next = addGroup(base, { id: 'pago', hideWhenEmpty: true })
    expect(next.groups).toEqual([
      { id: 'pago', aside: [], rows: [], hideWhenEmpty: true },
    ])
  })

  it('removeGroup lo saca por id', () => {
    const base = minimalCardDefinition({
      groups: [makeGroup('a'), makeGroup('b')],
    })
    expect(removeGroup(base, 'a').groups.map((g) => g.id)).toEqual(['b'])
  })

  it('moveGroup up/down intercambia posiciones y no hace nada en el extremo', () => {
    const base = minimalCardDefinition({
      groups: [makeGroup('a'), makeGroup('b'), makeGroup('c')],
    })
    expect(moveGroup(base, 'b', 'up').groups.map((g) => g.id)).toEqual([
      'b',
      'a',
      'c',
    ])
    expect(moveGroup(base, 'a', 'up')).toBe(base)
    expect(moveGroup(base, 'c', 'down')).toBe(base)
  })

  it('updateGroup mergea un patch', () => {
    const base = minimalCardDefinition({ groups: [makeGroup('a')] })
    const next = updateGroup(base, 'a', { band: 'cream' })
    expect(next.groups[0]!.band).toBe('cream')
  })

  it('moveGroupToIndex (arrastrar, §4.f commit 9 de §14) reordena a una posición arbitraria en un solo paso', () => {
    const base = minimalCardDefinition({
      groups: [makeGroup('a'), makeGroup('b'), makeGroup('c'), makeGroup('d')],
    })
    // 'a' pasa a la posición 2 (entre 'c' y 'd'): un solo llamado, no tres
    // `moveGroup('down')` como haría el teclado.
    expect(moveGroupToIndex(base, 'a', 2).groups.map((g) => g.id)).toEqual([
      'b',
      'c',
      'a',
      'd',
    ])
    // Soltar en el lugar: misma referencia, cero pasos de historial.
    expect(moveGroupToIndex(base, 'a', 0)).toBe(base)
    // Id inexistente: no hace nada.
    expect(moveGroupToIndex(base, 'zzz', 1)).toBe(base)
  })
})

describe('groups: item rows', () => {
  it('addItemRow usa itemColumnsOfGroup (descuenta lo cubierto por aside)', () => {
    const base = minimalCardDefinition({
      groups: [
        makeGroup('a', [], {
          aside: [
            {
              span: ['value', 'value'],
              style: 'body',
              content: { kind: 'blank' },
            },
          ],
        }),
      ],
    })
    expect(itemColumnsOfGroup(base, base.groups[0]!).map((c) => c.id)).toEqual([
      'label',
    ])
    const next = addItemRow(base, 'a', 'r1')
    expect(Object.keys(next.groups[0]!.rows[0]!.cells)).toEqual(['label'])
  })

  it('removeItemRow/moveItemRow/updateItemRow operan sólo dentro del grupo', () => {
    const base = minimalCardDefinition({
      groups: [
        makeGroup('a', [
          blankItemRow('r1', ['label']),
          blankItemRow('r2', ['label']),
        ]),
      ],
    })
    const moved = moveItemRow(base, 'a', 'r2', 'up')
    expect(moved.groups[0]!.rows.map((r) => r.id)).toEqual(['r2', 'r1'])

    const removed = removeItemRow(base, 'a', 'r1')
    expect(removed.groups[0]!.rows.map((r) => r.id)).toEqual(['r2'])

    const updated = updateItemRow(base, 'a', 'r1', {
      hideWhen: [{ kind: 'zero', variable: 'x' }],
    })
    expect(updated.groups[0]!.rows[0]!.hideWhen).toEqual([
      { kind: 'zero', variable: 'x' },
    ])
  })

  it('moveItemRowToIndex (arrastrar, §4.f commit 9 de §14) reordena dentro del grupo en un solo paso', () => {
    const base = minimalCardDefinition({
      groups: [
        makeGroup('a', [
          blankItemRow('r1', ['label']),
          blankItemRow('r2', ['label']),
          blankItemRow('r3', ['label']),
        ]),
      ],
    })
    expect(
      moveItemRowToIndex(base, 'a', 'r1', 2).groups[0]!.rows.map((r) => r.id),
    ).toEqual(['r2', 'r3', 'r1'])
    // Soltar en el lugar: misma referencia.
    expect(moveItemRowToIndex(base, 'a', 'r1', 0)).toBe(base)
    expect(moveItemRowToIndex(base, 'a', 'zzz', 1)).toBe(base)
  })
})

// ── edit-ops.ts ─────────────────────────────────────────────────────────

describe('resizeColumn', () => {
  it('crece la columna y la vecina de la derecha compensa', () => {
    const base = minimalCardDefinition()
    const next = resizeColumn(base, 'label', 50)
    expect(next.columns.map((c) => c.width)).toEqual([530, 430])
  })

  it('la última columna toma de la izquierda', () => {
    const base = minimalCardDefinition()
    const next = resizeColumn(base, 'value', 50)
    expect(next.columns.map((c) => c.width)).toEqual([430, 530])
  })

  it('recorta para que la vecina no baje de MIN_COLUMN_WIDTH', () => {
    const base = minimalCardDefinition({
      columns: [
        { id: 'label', width: 30, label: 'L' },
        { id: 'value', width: 930, label: 'V' },
      ],
    })
    const next = resizeColumn(base, 'value', 50)
    expect(next.columns.map((c) => c.width)).toEqual([
      MIN_COLUMN_WIDTH,
      960 - MIN_COLUMN_WIDTH,
    ])
  })

  it('no hace nada si el delta llevaría a la vecina exactamente al límite dos veces (idempotente en el límite)', () => {
    const base = minimalCardDefinition({
      columns: [
        { id: 'label', width: MIN_COLUMN_WIDTH, label: 'L' },
        { id: 'value', width: 940, label: 'V' },
      ],
    })
    expect(resizeColumn(base, 'value', 50).columns[0]!.width).toBe(
      MIN_COLUMN_WIDTH,
    )
  })

  it('no hace nada si el id no existe, si delta es 0, o si es la única columna', () => {
    const base = minimalCardDefinition()
    expect(resizeColumn(base, 'nope', 10)).toBe(base)
    expect(resizeColumn(base, 'label', 0)).toBe(base)
    const single = minimalCardDefinition({
      columns: [{ id: 'label', width: 960, label: 'L' }],
    })
    expect(resizeColumn(single, 'label', 10)).toBe(single)
  })
})

describe('updateColumnLabel / addColumnWithLabel', () => {
  it('updateColumnLabel cambia sólo la etiqueta', () => {
    const base = minimalCardDefinition()
    const next = updateColumnLabel(base, 'label', 'Descripción')
    expect(next.columns[0]!.label).toBe('Descripción')
    expect(updateColumnLabel(base, 'nope', 'x')).toBe(base)
  })

  it('addColumnWithLabel genera un id único a partir de la etiqueta', () => {
    const base = minimalCardDefinition()
    const next = addColumnWithLabel(base, 'Tipo de Cambio', {
      afterColumnId: 'label',
      widthSourceColumnId: 'value',
      width: 100,
    })
    expect(next.columns.map((c) => c.id)).toEqual([
      'label',
      'tipo-de-cambio',
      'value',
    ])
  })
})

describe('fixed rows (header/totals/footer)', () => {
  it('addFixedRow agrega una celda span:all con el primer estilo declarado', () => {
    const base = minimalCardDefinition()
    const next = addFixedRow(base, 'header', { afterRowId: null, text: 'Nota' })
    expect(next.header).toHaveLength(1)
    expect(next.header[0]!.cells).toEqual([textCell('Nota')])
  })

  it('addFixedRow respeta afterRowId', () => {
    const base = minimalCardDefinition({
      header: [{ id: 'a', cells: [textCell('A')] }],
    })
    const next = addFixedRow(base, 'header', { afterRowId: 'a', text: 'B' })
    expect(next.header.map((r) => r.id)).toEqual(['a', 'b'])
  })

  it('moveFixedRow / removeFixedRow operan sobre la sección correcta', () => {
    const base = minimalCardDefinition({
      totals: {
        rows: [
          { id: 'r1', cells: [textCell('1')] },
          { id: 'r2', cells: [textCell('2')] },
        ],
        aside: [],
      },
    })
    const moved = moveFixedRow(base, 'totals', 'r2', 'up')
    expect(moved.totals.rows.map((r) => r.id)).toEqual(['r2', 'r1'])
    const removed = removeFixedRow(base, 'totals', 'r1')
    expect(removed.totals.rows.map((r) => r.id)).toEqual(['r2'])
    expect(removeFixedRow(base, 'totals', 'nope')).toBe(base)
  })

  it('moveFixedRowToIndex (arrastrar, §4.f commit 9 de §14) reordena en un solo paso', () => {
    const base = minimalCardDefinition({
      totals: {
        rows: [
          { id: 'r1', cells: [textCell('1')] },
          { id: 'r2', cells: [textCell('2')] },
          { id: 'r3', cells: [textCell('3')] },
        ],
        aside: [],
      },
    })
    expect(
      moveFixedRowToIndex(base, 'totals', 'r3', 0).totals.rows.map((r) => r.id),
    ).toEqual(['r3', 'r1', 'r2'])
    expect(moveFixedRowToIndex(base, 'totals', 'r1', 0)).toBe(base)
  })

  it('duplicateFixedRow copia la fila con un id único, inmediatamente después', () => {
    const base = minimalCardDefinition({
      footer: [{ id: 'nota', cells: [textCell('Nota real')] }],
    })
    const next = duplicateFixedRow(base, 'footer', 'nota')
    expect(next.footer.map((r) => r.id)).toEqual(['nota', 'nota-2'])
    expect(next.footer[1]!.cells).toEqual(next.footer[0]!.cells)
  })

  it('updateFixedRowHideWhen agrega y borra la clave (exactOptionalPropertyTypes)', () => {
    const base = minimalCardDefinition({
      header: [{ id: 'a', cells: [] }],
    })
    const withRule = updateFixedRowHideWhen(base, 'header', 'a', [
      { kind: 'zero', variable: 'x' },
    ])
    expect(withRule.header[0]!.hideWhen).toEqual([
      { kind: 'zero', variable: 'x' },
    ])
    const cleared = updateFixedRowHideWhen(withRule, 'header', 'a', undefined)
    expect(cleared.header[0]).not.toHaveProperty('hideWhen')
  })

  it('addFixedCell / removeFixedCell / updateFixedCell', () => {
    const base = minimalCardDefinition({
      header: [{ id: 'a', cells: [textCell('uno')] }],
    })
    const added = addFixedCell(base, 'header', 'a', textCell('dos'))
    expect(added.header[0]!.cells).toHaveLength(2)
    const updated = updateFixedCell(added, 'header', 'a', 1, {
      content: { kind: 'text', text: 'DOS' },
    })
    expect(updated.header[0]!.cells[1]!.content).toEqual({
      kind: 'text',
      text: 'DOS',
    })
    const removed = removeFixedCell(updated, 'header', 'a', 0)
    expect(removed.header[0]!.cells).toHaveLength(1)
    expect(removed.header[0]!.cells[0]!.content).toEqual({
      kind: 'text',
      text: 'DOS',
    })
  })
})

describe('celdas laterales de totales', () => {
  it('addTotalsAsideCell / updateTotalsAsideCell / removeTotalsAsideCell', () => {
    const base = minimalCardDefinition()
    const cell = defaultAsideCell(base)
    const added = addTotalsAsideCell(base, cell)
    expect(added.totals.aside).toEqual([cell])
    const updated = updateTotalsAsideCell(added, 0, {
      content: { kind: 'text', text: 'Nota' },
    })
    expect(updated.totals.aside[0]!.content).toEqual({
      kind: 'text',
      text: 'Nota',
    })
    const removed = removeTotalsAsideCell(updated, 0)
    expect(removed.totals.aside).toHaveLength(0)
  })
})

describe('grupos: aside, duplicar, insertar debajo', () => {
  it('addGroupWithLabel genera id y hideWhenEmpty:true', () => {
    const base = minimalCardDefinition()
    const next = addGroupWithLabel(base, 'Segundo pago')
    expect(next.groups[0]).toEqual({
      id: 'segundo-pago',
      aside: [],
      rows: [],
      hideWhenEmpty: true,
    })
  })

  it('duplicateGroup copia con id único e inserta después, conservando ids de fila', () => {
    const base = minimalCardDefinition({
      groups: [makeGroup('a', [blankItemRow('r1', ['label'])])],
    })
    const next = duplicateGroup(base, 'a')
    expect(next.groups.map((g) => g.id)).toEqual(['a', 'a-2'])
    expect(next.groups[1]!.rows[0]!.id).toBe('r1')
    // Es una copia independiente: mutar una no toca la otra.
    expect(next.groups[1]!.rows).not.toBe(next.groups[0]!.rows)
  })

  it('duplicateGroup no hace nada si el id no existe', () => {
    const base = minimalCardDefinition()
    expect(duplicateGroup(base, 'nope')).toBe(base)
  })

  it('addGroupAsideCell / updateGroupAsideCell / removeGroupAsideCell', () => {
    const base = minimalCardDefinition({ groups: [makeGroup('a')] })
    const cell = defaultAsideCell(base)
    const added = addGroupAsideCell(base, 'a', cell)
    expect(added.groups[0]!.aside).toEqual([cell])
    const updated = updateGroupAsideCell(added, 'a', 0, { rowSpan: 'block' })
    expect(updated.groups[0]!.aside[0]!.rowSpan).toBe('block')
    const removed = removeGroupAsideCell(updated, 'a', 0)
    expect(removed.groups[0]!.aside).toHaveLength(0)
  })

  it('addItemRowAfter inserta en la posición pedida, no siempre al final', () => {
    const base = minimalCardDefinition({
      groups: [
        makeGroup('a', [
          blankItemRow('r1', ['label']),
          blankItemRow('r2', ['label']),
        ]),
      ],
    })
    const next = addItemRowAfter(base, 'a', 'r1', 'r1b')
    expect(next.groups[0]!.rows.map((r) => r.id)).toEqual(['r1', 'r1b', 'r2'])
  })

  it('duplicateItemRow copia una fila de ítem con id único', () => {
    const base = minimalCardDefinition({
      groups: [makeGroup('a', [blankItemRow('grua', ['label'])])],
    })
    const next = duplicateItemRow(base, 'a', 'grua')
    expect(next.groups[0]!.rows.map((r) => r.id)).toEqual(['grua', 'grua-2'])
  })

  it('updateItemCell mergea el patch de una celda existente y no crea una nueva', () => {
    const base = minimalCardDefinition({
      groups: [makeGroup('a', [blankItemRow('r1', ['label'])])],
    })
    const updated = updateItemCell(base, 'a', 'r1', 'label', {
      content: { kind: 'text', text: 'Grúa' },
    })
    expect(updated.groups[0]!.rows[0]!.cells.label).toEqual({
      content: { kind: 'text', text: 'Grúa' },
    })
    // Un columnId que no está en la fila no inventa una celda nueva.
    expect(
      updateItemCell(base, 'a', 'r1', 'nope', { content: { kind: 'blank' } })
        .groups[0]!.rows[0]!.cells,
    ).not.toHaveProperty('nope')
  })
})

describe('paleta, líneas y roles', () => {
  it('addPaletteColor genera un token único cuando la etiqueta colisiona', () => {
    const base = minimalCardDefinition()
    const next = addPaletteColor(base, 'Cream', '#eeeeee')
    expect(next.palette.cream).toBe(base.palette.cream) // el token existente no se toca
    expect(next.palette['cream-2']).toBe('#eeeeee')
  })

  it('setPaletteColor sólo pisa un token existente', () => {
    const base = minimalCardDefinition()
    expect(setPaletteColor(base, 'cream', '#123456').palette.cream).toBe(
      '#123456',
    )
    expect(setPaletteColor(base, 'nope', '#123456')).toBe(base)
  })

  it('removePaletteColor no reasigna usos, igual que el panel de hoy', () => {
    const base = minimalCardDefinition()
    const next = removePaletteColor(base, 'cream')
    expect(next.palette).not.toHaveProperty('cream')
    expect(next.styles.body!.bg).toBe('cream') // queda colgando, lo atrapa el validador
    expect(removePaletteColor(base, 'nope')).toBe(base)
  })

  it('setGridColor', () => {
    const base = minimalCardDefinition()
    expect(setGridColor(base, 'ink').grid).toBe('ink')
    expect(setGridColor(base, 'line')).toBe(base)
  })

  it('updateStyle mergea un patch de rol existente, no crea uno nuevo', () => {
    const base = minimalCardDefinition()
    const next = updateStyle(base, 'body', { fontSize: 18 })
    expect(next.styles.body!.fontSize).toBe(18)
    expect(next.styles.body!.fg).toBe('ink')
    expect(updateStyle(base, 'nope', { fontSize: 18 })).toBe(base)
  })
})

// ── setCellContentAt / setCellOverrideAt / removeCellAt (inspector, commit 6) ──

describe('setCellContentAt/setCellOverrideAt/removeCellAt: despacho por dirección', () => {
  it('setCellContentAt cambia el content de una item-cell, una fixed-cell, un aside de grupo y uno de totales', () => {
    const base = minimalCardDefinition({
      header: [{ id: 'h', cells: [textCell('hola')] }],
      groups: [makeGroup('a', [blankItemRow('r1', ['label'])])],
      totals: { rows: [], aside: [defaultAsideCellFor()] },
    })
    const withGroupAside = addGroupAsideCell(base, 'a', defaultAsideCellFor())

    expect(
      setCellContentAt(
        base,
        { kind: 'item-cell', groupId: 'a', rowId: 'r1', columnId: 'label' },
        { kind: 'text', text: 'Grúa' },
      ).groups[0]!.rows[0]!.cells.label,
    ).toEqual({ content: { kind: 'text', text: 'Grúa' } })

    expect(
      setCellContentAt(
        base,
        { kind: 'fixed-cell', section: 'header', rowId: 'h', index: 0 },
        { kind: 'text', text: 'chau' },
      ).header[0]!.cells[0]!.content,
    ).toEqual({ kind: 'text', text: 'chau' })

    expect(
      setCellContentAt(
        base,
        { kind: 'totals-aside', index: 0 },
        { kind: 'text', text: 'nota' },
      ).totals.aside[0]!.content,
    ).toEqual({ kind: 'text', text: 'nota' })

    expect(
      setCellContentAt(
        withGroupAside,
        { kind: 'group-aside', groupId: 'a', index: 0 },
        { kind: 'text', text: 'TC' },
      ).groups[0]!.aside[0]!.content,
    ).toEqual({ kind: 'text', text: 'TC' })

    // Una dirección que no es de celda no hace nada.
    expect(setCellContentAt(base, { kind: 'card' }, { kind: 'blank' })).toBe(
      base,
    )
  })

  it('setCellOverrideAt fija y BORRA el override — un merge por patch no puede borrar una clave', () => {
    const base = minimalCardDefinition({
      header: [{ id: 'h', cells: [textCell('hola')] }],
      groups: [makeGroup('a', [blankItemRow('r1', ['label'])])],
    })

    const withOverride = setCellOverrideAt(
      base,
      { kind: 'item-cell', groupId: 'a', rowId: 'r1', columnId: 'label' },
      { bg: 'cream' },
    )
    expect(withOverride.groups[0]!.rows[0]!.cells.label!.override).toEqual({
      bg: 'cream',
    })
    const cleared = setCellOverrideAt(
      withOverride,
      { kind: 'item-cell', groupId: 'a', rowId: 'r1', columnId: 'label' },
      undefined,
    )
    expect(cleared.groups[0]!.rows[0]!.cells.label).not.toHaveProperty(
      'override',
    )

    const fixedWithOverride = setCellOverrideAt(
      base,
      { kind: 'fixed-cell', section: 'header', rowId: 'h', index: 0 },
      { fg: 'ink' },
    )
    expect(fixedWithOverride.header[0]!.cells[0]!.override).toEqual({
      fg: 'ink',
    })
    expect(
      setCellOverrideAt(
        fixedWithOverride,
        { kind: 'fixed-cell', section: 'header', rowId: 'h', index: 0 },
        undefined,
      ).header[0]!.cells[0],
    ).not.toHaveProperty('override')
  })

  it('removeCellAt despacha a removeFixedCell/removeTotalsAsideCell/removeGroupAsideCell y no hace nada para item-cell', () => {
    const base = minimalCardDefinition({
      header: [{ id: 'h', cells: [textCell('uno'), textCell('dos')] }],
      totals: { rows: [], aside: [defaultAsideCellFor()] },
      groups: [
        {
          id: 'a',
          rows: [],
          aside: [defaultAsideCellFor()],
          hideWhenEmpty: true,
        },
      ],
    })

    expect(
      removeCellAt(base, {
        kind: 'fixed-cell',
        section: 'header',
        rowId: 'h',
        index: 0,
      }).header[0]!.cells,
    ).toHaveLength(1)
    expect(
      removeCellAt(base, { kind: 'totals-aside', index: 0 }).totals.aside,
    ).toHaveLength(0)
    expect(
      removeCellAt(base, { kind: 'group-aside', groupId: 'a', index: 0 })
        .groups[0]!.aside,
    ).toHaveLength(0)
    expect(
      removeCellAt(base, {
        kind: 'item-cell',
        groupId: 'a',
        rowId: 'r1',
        columnId: 'label',
      }),
    ).toBe(base)
  })
})

function defaultAsideCellFor(): Cell {
  return defaultAsideCell(minimalCardDefinition())
}

// ── setCellSpanAt / setStyleWrap (§10 caso 2(a) y caso 5, commit 13) ───────

describe('setCellSpanAt', () => {
  it('cambia el span de fixed-cell/totals-aside/group-aside', () => {
    const base = minimalCardDefinition({
      header: [{ id: 'h', cells: [textCell('hola', ['label', 'value'])] }],
      groups: [makeGroup('a', [])],
      totals: { rows: [], aside: [defaultAsideCellFor()] },
    })
    const withGroupAside = addGroupAsideCell(base, 'a', defaultAsideCellFor())

    expect(
      setCellSpanAt(
        base,
        { kind: 'fixed-cell', section: 'header', rowId: 'h', index: 0 },
        'all',
      ).header[0]!.cells[0]!.span,
    ).toBe('all')

    expect(
      setCellSpanAt(base, { kind: 'totals-aside', index: 0 }, [
        'label',
        'label',
      ]).totals.aside[0]!.span,
    ).toEqual(['label', 'label'])

    expect(
      setCellSpanAt(
        withGroupAside,
        { kind: 'group-aside', groupId: 'a', index: 0 },
        ['value', 'value'],
      ).groups[0]!.aside[0]!.span,
    ).toEqual(['value', 'value'])
  })

  it('no hace nada en una dirección que no es de celda con span propio (item-cell, card)', () => {
    const base = minimalCardDefinition({
      groups: [makeGroup('a', [blankItemRow('r1', ['label'])])],
    })
    expect(
      setCellSpanAt(
        base,
        { kind: 'item-cell', groupId: 'a', rowId: 'r1', columnId: 'label' },
        'all',
      ),
    ).toBe(base)
    expect(setCellSpanAt(base, { kind: 'card' }, 'all')).toBe(base)
  })
})

describe('setStyleWrap', () => {
  it('fija wrap en true/false, y lo BORRA (no lo deja en undefined explícito) con undefined', () => {
    const base = minimalCardDefinition()

    const wrapping = setStyleWrap(base, 'body', true)
    expect(wrapping.styles.body!.wrap).toBe(true)

    const notWrapping = setStyleWrap(wrapping, 'body', false)
    expect(notWrapping.styles.body!.wrap).toBe(false)

    const unset = setStyleWrap(notWrapping, 'body', undefined)
    expect(unset.styles.body).not.toHaveProperty('wrap')
  })

  it('no hace nada si el rol no existe', () => {
    const base = minimalCardDefinition()
    expect(setStyleWrap(base, 'no-existe', true)).toBe(base)
  })
})
