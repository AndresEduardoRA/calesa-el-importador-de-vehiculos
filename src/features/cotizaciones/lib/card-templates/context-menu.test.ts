import { describe, expect, it } from 'vitest'
import { contextMenuEntriesFor } from './context-menu'
import {
  blankItemRow,
  makeGroup,
  minimalCardDefinition,
  textCell,
} from './test-fixtures'
import type { NodeAddress } from './address'

function actionLabels(
  entries: ReturnType<typeof contextMenuEntriesFor>,
): string[] {
  return entries
    .filter((e) => e.kind === 'action')
    .map((e) => (e as { label: string }).label)
}

describe('contextMenuEntriesFor', () => {
  it('una fila fija en el medio del bloque: subir y bajar habilitados', () => {
    const definition = minimalCardDefinition({
      header: [
        { id: 'a', cells: [textCell('A')] },
        { id: 'b', cells: [textCell('B')] },
        { id: 'c', cells: [textCell('C')] },
      ],
    })
    const address: NodeAddress = {
      kind: 'fixed-row',
      section: 'header',
      rowId: 'b',
    }
    const entries = contextMenuEntriesFor(definition, address)
    const move = entries.filter((e) => e.kind === 'action')
    expect(move.find((e) => e.label === 'Subir fila')?.disabled).toBe(false)
    expect(move.find((e) => e.label === 'Bajar fila')?.disabled).toBe(false)
  })

  it('la primera fila de un bloque: subir deshabilitado, bajar no', () => {
    const definition = minimalCardDefinition({
      header: [
        { id: 'a', cells: [textCell('A')] },
        { id: 'b', cells: [textCell('B')] },
      ],
    })
    const address: NodeAddress = {
      kind: 'fixed-row',
      section: 'header',
      rowId: 'a',
    }
    const entries = contextMenuEntriesFor(definition, address)
    const move = entries.filter((e) => e.kind === 'action')
    expect(move.find((e) => e.label === 'Subir fila')?.disabled).toBe(true)
    expect(move.find((e) => e.label === 'Bajar fila')?.disabled).toBe(false)
  })

  it('la última fila de un grupo: bajar deshabilitado', () => {
    const definition = minimalCardDefinition({
      groups: [
        makeGroup('g1', [
          blankItemRow('r1', ['label', 'value']),
          blankItemRow('r2', ['label', 'value']),
        ]),
      ],
    })
    const address: NodeAddress = {
      kind: 'item-row',
      groupId: 'g1',
      rowId: 'r2',
    }
    const entries = contextMenuEntriesFor(definition, address)
    const move = entries.filter((e) => e.kind === 'action')
    expect(move.find((e) => e.label === 'Bajar fila')?.disabled).toBe(true)
  })

  it('un solo grupo: subir y bajar deshabilitados', () => {
    const definition = minimalCardDefinition({
      groups: [makeGroup('g1', [blankItemRow('r1', ['label', 'value'])])],
    })
    const address: NodeAddress = { kind: 'group', groupId: 'g1' }
    const entries = contextMenuEntriesFor(definition, address)
    const move = entries.filter((e) => e.kind === 'action')
    expect(move.find((e) => e.label === 'Subir grupo')?.disabled).toBe(true)
    expect(move.find((e) => e.label === 'Bajar grupo')?.disabled).toBe(true)
  })

  it('una celda de texto ofrece "Escribir"; una de valor, no', () => {
    const definition = minimalCardDefinition({
      groups: [
        makeGroup('g1', [
          {
            id: 'r1',
            hideWhen: [],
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
          },
        ]),
      ],
    })
    const textAddress: NodeAddress = {
      kind: 'item-cell',
      groupId: 'g1',
      rowId: 'r1',
      columnId: 'label',
    }
    const valueAddress: NodeAddress = {
      kind: 'item-cell',
      groupId: 'g1',
      rowId: 'r1',
      columnId: 'value',
    }
    expect(
      actionLabels(contextMenuEntriesFor(definition, textAddress)),
    ).toContain('Escribir')
    expect(
      actionLabels(contextMenuEntriesFor(definition, valueAddress)),
    ).not.toContain('Escribir')
  })

  it('una celda de ítem agrupa las acciones de su fila bajo un encabezado con su nombre', () => {
    const definition = minimalCardDefinition({
      groups: [
        makeGroup('g1', [
          {
            id: 'grua',
            hideWhen: [],
            cells: { label: { content: { kind: 'text', text: 'Grúa' } } },
          },
        ]),
      ],
    })
    const address: NodeAddress = {
      kind: 'item-cell',
      groupId: 'g1',
      rowId: 'grua',
      columnId: 'label',
    }
    const entries = contextMenuEntriesFor(definition, address)
    expect(entries[0]).toEqual({ kind: 'heading', label: 'Fila «Grúa»' })
    expect(actionLabels(entries)).toEqual([
      'Subir fila',
      'Bajar fila',
      'Duplicar',
      'Eliminar',
      'Vaciar',
      'Escribir',
    ])
  })

  it('el resumen (card) no ofrece menú', () => {
    const definition = minimalCardDefinition()
    expect(contextMenuEntriesFor(definition, { kind: 'card' })).toEqual([])
  })
})
