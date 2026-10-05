import { describe, expect, it } from 'vitest'
import type { FlowRequirement } from './flow-model'
import {
  candidateOf,
  chinaEntityName,
  impactSentence,
  outOfRuleHeadline,
  outOfRuleHref,
  usaEntityName,
} from './phase-out-of-rule'

/**
 * El «¿cuántos quedarían fuera de regla?» del inspector (H3): el número lo calcula la base; acá se
 * arma el candidato por el que se pregunta y se redacta la respuesta, con el género de cada flujo.
 */

const base: FlowRequirement = {
  id: 'r1',
  kind: 'field',
  isBlocking: false,
  fieldKey: 'transport.carrier',
  fieldLabel: 'Naviera',
  documentTypeId: null,
  documentTypeName: null,
  minFiles: 1,
  maxFiles: null,
  allowedMimeTypes: null,
  wait: null,
} as unknown as FlowRequirement

describe('candidateOf', () => {
  it('un dato pregunta por su clave', () => {
    expect(candidateOf(base)).toEqual({
      kind: 'field',
      fieldKey: 'transport.carrier',
    })
  })

  it('un documento pregunta por su tipo y su forma tal como está guardada', () => {
    expect(
      candidateOf({
        ...base,
        kind: 'document',
        fieldKey: null,
        documentTypeId: 'dt1',
        minFiles: 2,
        maxFiles: 3,
        allowedMimeTypes: ['application/pdf'],
      }),
    ).toEqual({
      kind: 'document',
      documentTypeId: 'dt1',
      minFiles: 2,
      maxFiles: 3,
      allowedMimeTypes: ['application/pdf'],
    })
  })

  it('una espera no tiene candidato: es de H10', () => {
    expect(candidateOf({ ...base, kind: 'wait', fieldKey: null })).toBeNull()
  })
})

describe('impactSentence', () => {
  it.each([
    [
      'usa',
      { checked: 5, unmet: 3 },
      '3 de los 5 vehículos que están acá no lo cumplen hoy: quedarían fuera de regla.',
    ],
    [
      'usa',
      { checked: 5, unmet: 1 },
      '1 de los 5 vehículos que están acá no lo cumple hoy: quedaría fuera de regla.',
    ],
    [
      'usa',
      { checked: 1, unmet: 1 },
      'El único vehículo que está acá no lo cumple hoy: quedaría fuera de regla.',
    ],
    [
      'usa',
      { checked: 4, unmet: 0 },
      'Los 4 vehículos que están acá ya lo cumplen: ninguno quedaría fuera de regla.',
    ],
    [
      'usa',
      { checked: 1, unmet: 0 },
      'El único vehículo que está acá ya lo cumple: ninguno quedaría fuera de regla.',
    ],
    [
      'china',
      { checked: 5, unmet: 3 },
      '3 de las 5 unidades que están acá no lo cumplen hoy: quedarían fuera de regla.',
    ],
    [
      'china',
      { checked: 1, unmet: 1 },
      'La única unidad que está acá no lo cumple hoy: quedaría fuera de regla.',
    ],
    [
      'china',
      { checked: 2, unmet: 0 },
      'Las 2 unidades que están acá ya lo cumplen: ninguna quedaría fuera de regla.',
    ],
    [
      'parts',
      { checked: 6, unmet: 2 },
      '2 de los 6 repuestos que están acá no lo cumplen hoy: quedarían fuera de regla.',
    ],
  ] as const)('%s %j', (kind, impact, expected) => {
    expect(impactSentence(kind, impact)).toBe(expected)
  })

  it('sin nadie a quien contarle (la fase vacía o que quien mira no ve) no dice nada', () => {
    expect(impactSentence('usa', { checked: 0, unmet: 0 })).toBeNull()
  })
})

describe('nombres y enlaces', () => {
  it('el titular concuerda en número y en flujo', () => {
    expect(outOfRuleHeadline('usa', 1)).toBe('1 vehículo fuera de regla')
    expect(outOfRuleHeadline('usa', 3)).toBe('3 vehículos fuera de regla')
    expect(outOfRuleHeadline('china', 2)).toBe('2 unidades fuera de regla')
    expect(outOfRuleHeadline('parts', 2)).toBe('2 repuestos fuera de regla')
  })

  it('un vehículo se nombra con su lote, una unidad con su VIN si lo tiene', () => {
    expect(usaEntityName('Toyota Hilux', '56001')).toBe(
      'Toyota Hilux · lote 56001',
    )
    expect(usaEntityName('Toyota Hilux', null)).toBe('Toyota Hilux')
    expect(chinaEntityName('Montacargas X', 'VIN123')).toBe(
      'Montacargas X (VIN VIN123)',
    )
    expect(chinaEntityName('Montacargas X', null)).toBe('Montacargas X')
  })

  it('cada enlace lleva a la ficha de su flujo (el repuesto, a su proyecto con el drawer abierto)', () => {
    expect(outOfRuleHref.usa('v1')).toBe('/vehiculos/usa/v1')
    expect(outOfRuleHref.china('u1')).toBe('/china/unidades/u1')
    expect(outOfRuleHref.parts('p1', 'i1')).toBe(
      '/repuestos/proyectos/p1?item=i1',
    )
  })
})
