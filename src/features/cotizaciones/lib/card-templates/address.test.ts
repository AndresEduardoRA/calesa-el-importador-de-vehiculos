import { describe, expect, it } from 'vitest'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import {
  addressesEqual,
  addressKey,
  labelOf,
  parentAddress,
  parseAddressKey,
  resolveAddress,
  type NodeAddress,
} from './address'

const SAMPLE: QuoteCardDefinition = {
  schema: 1,
  source: 'usa',
  width: 960,
  fontFamily: 'Arial, Helvetica, sans-serif',
  grid: 'line',
  palette: { line: '#000000', band: '#ffcc00' },
  columns: [
    { id: 'label', width: 300, label: 'Concepto' },
    { id: 'value', width: 300, label: 'Monto' },
    { id: 'term', width: 360, label: 'Plazo' },
  ],
  styles: {
    title: {
      bg: 'band',
      fg: 'line',
      fontSize: 20,
      fontWeight: 700,
      align: 'center',
      padding: [4, 8],
    },
    itemLabel: {
      bg: 'band',
      fg: 'line',
      fontSize: 14,
      fontWeight: 400,
      align: 'left',
      padding: [4, 8],
    },
    itemValue: {
      bg: 'band',
      fg: 'line',
      fontSize: 14,
      fontWeight: 700,
      align: 'right',
      padding: [4, 8],
    },
    itemTerm: {
      bg: 'band',
      fg: 'line',
      fontSize: 14,
      fontWeight: 400,
      align: 'left',
      padding: [4, 8],
    },
  },
  lookups: {},
  header: [
    {
      id: 'titulo',
      cells: [
        {
          span: 'all',
          content: { kind: 'text', text: 'COTIZACIÓN' },
          style: 'title',
        },
      ],
    },
  ],
  groups: [
    {
      id: 'primer-pago',
      band: 'band',
      rows: [
        {
          id: 'grua',
          cells: {
            label: { content: { kind: 'text', text: 'Grúa' } },
            value: {
              content: {
                kind: 'value',
                variable: 'crane',
                format: 'usd-suffix',
              },
            },
          },
          hideWhen: [{ kind: 'zero', variable: 'crane' }],
        },
      ],
      aside: [
        {
          span: ['term', 'term'],
          content: { kind: 'text', text: 'Contado' },
          style: 'itemTerm',
          rowSpan: 'block',
        },
      ],
      hideWhenEmpty: true,
    },
    // Id sin letras humanizables: cae al fallback posicional en `labelOf`.
    {
      id: '---',
      rows: [],
      aside: [],
      hideWhenEmpty: true,
    },
  ],
  totals: {
    rows: [
      {
        id: 'usd',
        cells: [
          {
            span: ['label', 'label'],
            content: { kind: 'text', text: 'TOTAL:' },
            style: 'title',
          },
          {
            span: ['value', 'value'],
            content: {
              kind: 'value',
              variable: 'total_usd',
              format: 'usd-prefix',
            },
            style: 'itemValue',
          },
        ],
      },
    ],
    aside: [
      {
        span: ['term', 'term'],
        content: { kind: 'logo' },
        style: 'itemTerm',
        rowSpan: 'block',
      },
    ],
  },
  footer: [
    {
      id: 'nota',
      cells: [
        {
          span: 'all',
          content: { kind: 'text', text: 'Nota' },
          style: 'itemLabel',
        },
      ],
    },
  ],
}

describe('addressKey / parseAddressKey', () => {
  const cases: NodeAddress[] = [
    { kind: 'card' },
    { kind: 'column', columnId: 'value' },
    { kind: 'section', section: 'totals' },
    { kind: 'fixed-row', section: 'header', rowId: 'titulo' },
    { kind: 'fixed-cell', section: 'header', rowId: 'titulo', index: 0 },
    { kind: 'totals-aside', index: 0 },
    { kind: 'group', groupId: 'primer-pago' },
    { kind: 'group-aside', groupId: 'primer-pago', index: 0 },
    { kind: 'item-row', groupId: 'primer-pago', rowId: 'grua' },
    {
      kind: 'item-cell',
      groupId: 'primer-pago',
      rowId: 'grua',
      columnId: 'value',
    },
    { kind: 'role', styleId: 'itemValue' },
  ]

  it.each(cases)('hace la ida y vuelta con $kind', (address) => {
    const key = addressKey(address)
    expect(parseAddressKey(key)).toEqual(address)
  })

  it('produce la forma canónica de §4.b', () => {
    expect(
      addressKey({ kind: 'fixed-row', section: 'header', rowId: 'titulo' }),
    ).toBe('fixed-row:header/titulo')
    expect(
      addressKey({
        kind: 'item-cell',
        groupId: 'primer-pago',
        rowId: 'grua',
        columnId: 'value',
      }),
    ).toBe('item-cell:primer-pago/grua/value')
  })

  it('devuelve undefined para una clave que no reconoce', () => {
    expect(parseAddressKey('')).toBeUndefined()
    expect(parseAddressKey('fixed-row:header')).toBeUndefined()
    expect(parseAddressKey('fixed-row:un-origen-raro/x')).toBeUndefined()
    expect(parseAddressKey('totals-aside:no-es-numero')).toBeUndefined()
    expect(parseAddressKey('kind-desconocido:x')).toBeUndefined()
  })
})

describe('addressesEqual', () => {
  it('compara por valor, no por referencia', () => {
    expect(
      addressesEqual(
        { kind: 'group', groupId: 'primer-pago' },
        { kind: 'group', groupId: 'primer-pago' },
      ),
    ).toBe(true)
    expect(
      addressesEqual(
        { kind: 'group', groupId: 'primer-pago' },
        { kind: 'group', groupId: 'segundo-pago' },
      ),
    ).toBe(false)
  })

  it('trata undefined como "sin selección", igual a undefined nada más', () => {
    expect(addressesEqual(undefined, undefined)).toBe(true)
    expect(addressesEqual({ kind: 'card' }, undefined)).toBe(false)
  })
})

describe('parentAddress', () => {
  it('sigue la tabla de §4.b', () => {
    expect(parentAddress({ kind: 'card' })).toBeUndefined()
    expect(parentAddress({ kind: 'column', columnId: 'value' })).toEqual({
      kind: 'card',
    })
    expect(
      parentAddress({ kind: 'fixed-row', section: 'header', rowId: 'titulo' }),
    ).toEqual({ kind: 'section', section: 'header' })
    expect(
      parentAddress({
        kind: 'fixed-cell',
        section: 'header',
        rowId: 'titulo',
        index: 0,
      }),
    ).toEqual({ kind: 'fixed-row', section: 'header', rowId: 'titulo' })
    expect(parentAddress({ kind: 'totals-aside', index: 0 })).toEqual({
      kind: 'section',
      section: 'totals',
    })
    expect(parentAddress({ kind: 'group', groupId: 'primer-pago' })).toEqual({
      kind: 'card',
    })
    expect(
      parentAddress({ kind: 'group-aside', groupId: 'primer-pago', index: 0 }),
    ).toEqual({ kind: 'group', groupId: 'primer-pago' })
    expect(
      parentAddress({
        kind: 'item-row',
        groupId: 'primer-pago',
        rowId: 'grua',
      }),
    ).toEqual({ kind: 'group', groupId: 'primer-pago' })
    expect(
      parentAddress({
        kind: 'item-cell',
        groupId: 'primer-pago',
        rowId: 'grua',
        columnId: 'value',
      }),
    ).toEqual({ kind: 'item-row', groupId: 'primer-pago', rowId: 'grua' })
    expect(parentAddress({ kind: 'role', styleId: 'itemValue' })).toEqual({
      kind: 'card',
    })
  })
})

describe('resolveAddress', () => {
  it('encuentra el nodo real para cada tipo', () => {
    expect(resolveAddress(SAMPLE, { kind: 'card' })).toEqual({
      kind: 'card',
      definition: SAMPLE,
    })
    expect(
      resolveAddress(SAMPLE, { kind: 'column', columnId: 'value' }),
    ).toEqual({ kind: 'column', column: SAMPLE.columns[1] })
    expect(
      resolveAddress(SAMPLE, {
        kind: 'fixed-row',
        section: 'header',
        rowId: 'titulo',
      }),
    ).toEqual({ kind: 'fixed-row', section: 'header', row: SAMPLE.header[0] })
    expect(
      resolveAddress(SAMPLE, {
        kind: 'fixed-cell',
        section: 'header',
        rowId: 'titulo',
        index: 0,
      }),
    ).toEqual({
      kind: 'fixed-cell',
      section: 'header',
      row: SAMPLE.header[0],
      cell: SAMPLE.header[0]!.cells[0],
    })
    expect(resolveAddress(SAMPLE, { kind: 'totals-aside', index: 0 })).toEqual({
      kind: 'totals-aside',
      cell: SAMPLE.totals.aside[0],
    })
    expect(
      resolveAddress(SAMPLE, { kind: 'group', groupId: 'primer-pago' }),
    ).toEqual({ kind: 'group', group: SAMPLE.groups[0] })
    expect(
      resolveAddress(SAMPLE, {
        kind: 'group-aside',
        groupId: 'primer-pago',
        index: 0,
      }),
    ).toEqual({
      kind: 'group-aside',
      group: SAMPLE.groups[0],
      cell: SAMPLE.groups[0]!.aside[0],
    })
    expect(
      resolveAddress(SAMPLE, {
        kind: 'item-row',
        groupId: 'primer-pago',
        rowId: 'grua',
      }),
    ).toEqual({
      kind: 'item-row',
      group: SAMPLE.groups[0],
      row: SAMPLE.groups[0]!.rows[0],
    })
    expect(
      resolveAddress(SAMPLE, {
        kind: 'item-cell',
        groupId: 'primer-pago',
        rowId: 'grua',
        columnId: 'value',
      }),
    ).toEqual({
      kind: 'item-cell',
      group: SAMPLE.groups[0],
      row: SAMPLE.groups[0]!.rows[0],
      columnId: 'value',
      cell: SAMPLE.groups[0]!.rows[0]!.cells.value,
    })
    expect(
      resolveAddress(SAMPLE, { kind: 'role', styleId: 'itemValue' }),
    ).toEqual({
      kind: 'role',
      styleId: 'itemValue',
      style: SAMPLE.styles.itemValue,
    })
  })

  it('devuelve undefined cuando la dirección quedó colgando', () => {
    expect(
      resolveAddress(SAMPLE, { kind: 'column', columnId: 'no-existe' }),
    ).toBeUndefined()
    expect(
      resolveAddress(SAMPLE, { kind: 'group', groupId: 'no-existe' }),
    ).toBeUndefined()
    expect(
      resolveAddress(SAMPLE, {
        kind: 'item-row',
        groupId: 'primer-pago',
        rowId: 'no-existe',
      }),
    ).toBeUndefined()
    expect(
      resolveAddress(SAMPLE, {
        kind: 'item-cell',
        groupId: 'primer-pago',
        rowId: 'grua',
        columnId: 'term', // 'grua' no tiene celda para 'term'
      }),
    ).toBeUndefined()
    expect(
      resolveAddress(SAMPLE, { kind: 'role', styleId: 'no-existe' }),
    ).toBeUndefined()
  })
})

describe('labelOf', () => {
  it('deriva el rótulo de cada tipo, nunca vacío', () => {
    expect(labelOf(SAMPLE, { kind: 'card' })).toBe('Resumen')
    expect(labelOf(SAMPLE, { kind: 'column', columnId: 'value' })).toBe('Monto')
    expect(labelOf(SAMPLE, { kind: 'section', section: 'totals' })).toBe(
      'Totales',
    )
    expect(
      labelOf(SAMPLE, {
        kind: 'fixed-row',
        section: 'header',
        rowId: 'titulo',
      }),
    ).toBe('COTIZACIÓN')
    expect(
      labelOf(SAMPLE, {
        kind: 'fixed-cell',
        section: 'header',
        rowId: 'titulo',
        index: 0,
      }),
    ).toBe('COTIZACIÓN')
    expect(labelOf(SAMPLE, { kind: 'totals-aside', index: 0 })).toBe('Logo')
    expect(labelOf(SAMPLE, { kind: 'group', groupId: 'primer-pago' })).toBe(
      'Primer pago',
    )
    expect(
      labelOf(SAMPLE, {
        kind: 'group-aside',
        groupId: 'primer-pago',
        index: 0,
      }),
    ).toBe('Contado')
    // «grúa» no tiene ninguna celda de texto plano (label es texto → sí la usa)
    expect(
      labelOf(SAMPLE, {
        kind: 'item-row',
        groupId: 'primer-pago',
        rowId: 'grua',
      }),
    ).toBe('Grúa')
    expect(
      labelOf(SAMPLE, {
        kind: 'item-cell',
        groupId: 'primer-pago',
        rowId: 'grua',
        columnId: 'value',
      }),
    ).toBe('Monto')
    expect(labelOf(SAMPLE, { kind: 'role', styleId: 'itemValue' })).toBe(
      'itemValue',
    )
  })

  it('cae a un rótulo posicional cuando el id no se humaniza (§4.b)', () => {
    expect(labelOf(SAMPLE, { kind: 'group', groupId: '---' })).toBe('Grupo 2')
  })

  it('cae al id crudo cuando la dirección no resuelve a nada', () => {
    expect(labelOf(SAMPLE, { kind: 'group', groupId: 'zzz-no-existe' })).toBe(
      'Zzz no existe',
    )
    expect(
      labelOf(SAMPLE, {
        kind: 'item-row',
        groupId: 'primer-pago',
        rowId: 'no-existe',
      }),
    ).toBe('no-existe')
  })
})
