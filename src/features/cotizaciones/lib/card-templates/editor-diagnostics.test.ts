import { describe, expect, it } from 'vitest'
import type { HideRule } from '@/features/share/quote-card-definition'
import { diagnoseCardDefinition } from './editor-diagnostics'
import {
  blankItemRow,
  makeGroup,
  minimalCardDefinition,
  textCell,
} from './test-fixtures'

const NO_VARIABLES: readonly string[] = []

describe('diagnoseCardDefinition: sin filas (caso 1 de §10)', () => {
  it('marca la tarjeta entera y bloquea Publicar cuando no hay ninguna fila', () => {
    const definition = minimalCardDefinition()
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    const noRows = diagnostics.find((d) => d.id === 'no-rows')
    expect(noRows).toBeDefined()
    expect(noRows!.blocksPublish).toBe(true)
    expect(noRows!.address).toEqual({ kind: 'card' })
  })

  it('no aparece si hay al menos una fila en cualquier sección', () => {
    const withHeader = minimalCardDefinition({
      header: [{ id: 'a', cells: [] }],
    })
    expect(
      diagnoseCardDefinition(withHeader, NO_VARIABLES).some(
        (d) => d.id === 'no-rows',
      ),
    ).toBe(false)
  })

  it('es el ÚNICO diagnóstico que bloquea Publicar', () => {
    const definition = minimalCardDefinition({
      groups: [
        makeGroup('a', []),
        makeGroup('a', [blankItemRow('r', ['label'])]),
        makeGroup('a', [blankItemRow('r', ['nope'])]),
      ],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    expect(diagnostics.length).toBeGreaterThan(1)
    expect(diagnostics.filter((d) => d.blocksPublish).map((d) => d.id)).toEqual(
      [],
    )
  })
})

describe('diagnoseCardDefinition: grupo sin filas (caso 1b)', () => {
  it('marca cada grupo vacío, sin bloquear Publicar', () => {
    const definition = minimalCardDefinition({
      groups: [
        makeGroup('vacio', []),
        makeGroup('con-filas', [blankItemRow('r1', ['label'])]),
      ],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    const empty = diagnostics.find((d) => d.id === 'empty-group:vacio')
    expect(empty).toBeDefined()
    expect(empty!.severity).toBe('warning')
    expect(empty!.blocksPublish).toBeUndefined()
    expect(diagnostics.some((d) => d.id === 'empty-group:con-filas')).toBe(
      false,
    )
  })
})

describe('diagnoseCardDefinition: celda de ítem para una columna borrada (caso 2c)', () => {
  it('la detecta aunque el validador no la vea', () => {
    const definition = minimalCardDefinition({
      groups: [makeGroup('a', [blankItemRow('grua', ['label', 'exchange'])])],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    const orphan = diagnostics.find(
      (d) => d.id === 'orphan-item-cell:a/grua/exchange',
    )
    expect(orphan).toBeDefined()
    expect(orphan!.address).toEqual({
      kind: 'item-cell',
      groupId: 'a',
      rowId: 'grua',
      columnId: 'exchange',
    })
    expect(orphan!.message).toContain('exchange')
  })
})

describe('diagnoseCardDefinition: nodo desconocido (caso 3)', () => {
  it('un Content.kind que el esquema no declara se marca, en cualquier ubicación', () => {
    const definition = minimalCardDefinition({
      header: [
        {
          id: 'a',
          cells: [
            { span: 'all', style: 'body', content: { kind: 'image' } as never },
          ],
        },
      ],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    const unknown = diagnostics.find((d) =>
      d.id.startsWith('unknown-content:fixed-cell:header/a/0'),
    )
    expect(unknown).toBeDefined()
    expect(unknown!.message).toContain('image')
  })

  it('un HideRule.kind desconocido en una fila de ítem se marca', () => {
    const unknownRule = { kind: 'always' } as unknown as HideRule
    const definition = minimalCardDefinition({
      groups: [
        makeGroup('a', [{ id: 'r1', cells: {}, hideWhen: [unknownRule] }]),
      ],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    expect(
      diagnostics.some((d) => d.id === 'unknown-hide-rule:item-row:a/r1:0'),
    ).toBe(true)
  })

  it('no marca nada cuando todos los kind son conocidos', () => {
    const definition = minimalCardDefinition({
      header: [
        {
          id: 'a',
          cells: [textCell('hola')],
          hideWhen: [{ kind: 'zero', variable: 'x' }],
        },
      ],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    expect(diagnostics.some((d) => d.id.startsWith('unknown-'))).toBe(false)
  })
})

describe('diagnoseCardDefinition: ids duplicados (§13)', () => {
  it('grupo duplicado', () => {
    const definition = minimalCardDefinition({
      groups: [makeGroup('pago'), makeGroup('pago')],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    const dup = diagnostics.find((d) => d.id === 'duplicate-group-id:pago')
    expect(dup).toBeDefined()
    expect(dup!.message).toContain('2 grupos')
  })

  it('fila fija duplicada dentro de la misma sección', () => {
    const definition = minimalCardDefinition({
      footer: [
        { id: 'nota', cells: [] },
        { id: 'nota', cells: [] },
      ],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    expect(
      diagnostics.some((d) => d.id === 'duplicate-row-id:footer/nota'),
    ).toBe(true)
  })

  it('la misma fila de ítem repetida DENTRO de un grupo se marca; entre grupos distintos no', () => {
    const definition = minimalCardDefinition({
      groups: [
        makeGroup('a', [
          blankItemRow('r1', ['label']),
          blankItemRow('r1', ['label']),
        ]),
        makeGroup('b', [blankItemRow('r1', ['label'])]),
      ],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    expect(diagnostics.some((d) => d.id === 'duplicate-item-row-id:a/r1')).toBe(
      true,
    )
    expect(diagnostics.some((d) => d.id === 'duplicate-item-row-id:b/r1')).toBe(
      false,
    )
  })

  it('ninguno de estos bloquea Publicar', () => {
    const definition = minimalCardDefinition({
      groups: [
        makeGroup('pago'),
        makeGroup('pago', [blankItemRow('r', ['label'])]),
      ],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    expect(diagnostics.every((d) => !d.blocksPublish)).toBe(true)
  })
})

describe('diagnoseCardDefinition: {{tokens}} en texto (§13)', () => {
  it('un token que no es lookup ni variable permitida se marca', () => {
    const definition = minimalCardDefinition({
      footer: [
        {
          id: 'nota',
          cells: [textCell('Hola {{asesor}}, hoy es {{fecha_rara}}')],
        },
      ],
    })
    const diagnostics = diagnoseCardDefinition(definition, ['asesor'])
    expect(diagnostics.some((d) => d.id.includes('fecha_rara'))).toBe(true)
    expect(diagnostics.some((d) => d.id.includes(':asesor'))).toBe(false)
  })

  it('un token que coincide con un lookup declarado no se marca', () => {
    const definition = minimalCardDefinition({
      lookups: { titulo: { by: 'vehicleType', values: {}, default: 'x' } },
      footer: [{ id: 'nota', cells: [textCell('{{titulo}}')] }],
    })
    const diagnostics = diagnoseCardDefinition(definition, [])
    expect(diagnostics.some((d) => d.id.includes('titulo'))).toBe(false)
  })

  it('no mira celdas que no son de texto', () => {
    const definition = minimalCardDefinition({
      footer: [
        {
          id: 'nota',
          cells: [
            {
              span: 'all',
              style: 'body',
              content: { kind: 'value', variable: 'x', format: 'integer' },
            },
          ],
        },
      ],
    })
    expect(diagnoseCardDefinition(definition, NO_VARIABLES)).toHaveLength(0)
  })
})

describe('diagnoseCardDefinition: span colgante (caso 2a de §10)', () => {
  it('marca la celda puntual, además de lo que ya atrapa validateCardDefinition (no lo reemplaza)', () => {
    const definition = minimalCardDefinition({
      header: [{ id: 'a', cells: [textCell('x', ['label', 'nope'])] }],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    const dangling = diagnostics.find((d) => d.id.startsWith('dangling-span:'))
    expect(dangling).toBeDefined()
    expect(dangling!.severity).toBe('error')
    expect(dangling!.address).toEqual({
      kind: 'fixed-cell',
      section: 'header',
      rowId: 'a',
      index: 0,
    })
    expect(dangling!.message).toContain('«nope»')
    // 'label' SÍ es una columna real: no se la marca a ella.
    expect(dangling!.message).not.toContain('«label»')
  })

  it('no aparece con un span válido, ni con "all"', () => {
    const definition = minimalCardDefinition({
      header: [
        {
          id: 'a',
          cells: [textCell('x', ['label', 'value']), textCell('y', 'all')],
        },
      ],
    })
    const diagnostics = diagnoseCardDefinition(definition, NO_VARIABLES)
    expect(diagnostics.some((d) => d.id.startsWith('dangling-span:'))).toBe(
      false,
    )
  })
})
