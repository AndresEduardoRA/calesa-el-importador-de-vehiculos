import { describe, expect, it } from 'vitest'
import {
  docHint,
  expiredDocHint,
  FIELD_HINT,
  hasMissing,
  joinWithY,
  missingLine,
  outOfRuleSentence,
  outOfRuleTitle,
} from './phase-out-of-rule'

/**
 * «Fuera de regla» (H3): las etiquetas llegan redactadas por la base y sólo se ordenan en una frase,
 * en el mismo lenguaje que «Para pasar a…». Nada de esto evalúa una regla.
 */

describe('joinWithY', () => {
  it.each([
    [[], ''],
    [['A'], 'A'],
    [['A', 'B'], 'A y B'],
    [['A', 'B', 'C'], 'A, B y C'],
  ])('%j → «%s»', (items, expected) => {
    expect(joinWithY(items)).toBe(expected)
  })
})

describe('lo que falta', () => {
  const missing = {
    fields: ['Naviera', 'Contenedor'],
    docs: ['DUI (0 de 2)', 'Bill of Lading'],
  }

  it('la línea lleva los datos primero y los documentos después, como el mensaje de la RPC', () => {
    expect(missingLine(missing)).toBe(
      'Naviera, Contenedor, DUI (0 de 2), Bill of Lading',
    )
  })

  it('la frase es la de «Para pasar a…», con la fase actual', () => {
    expect(outOfRuleSentence('Embarcado', missing)).toBe(
      'Para cumplir «Embarcado» falta Naviera, Contenedor, DUI (0 de 2) y Bill of Lading.',
    )
    expect(
      outOfRuleSentence('Embarcado', { fields: ['Naviera'], docs: [] }),
    ).toBe('Para cumplir «Embarcado» falta Naviera.')
    expect(outOfRuleTitle('Embarcado')).toBe('Fuera de regla en «Embarcado»')
  })

  it('hasMissing: una entidad en regla no tiene qué mostrar', () => {
    expect(hasMissing({ fields: [], docs: [] })).toBe(false)
    expect(hasMissing({ fields: ['Naviera'], docs: [] })).toBe(true)
    expect(hasMissing({ fields: [], docs: ['DUI'] })).toBe(true)
  })

  it('un documento que SOBRA (pasó el tope) se arregla distinto que uno que falta', () => {
    expect(docHint('DUI (hay 3, máx. 2)')).toBe(
      'sobran archivos, dejá sólo los que pide la fase',
    )
    for (const doc of ['DUI', 'DUI (1 de 2)', 'DUI (sólo application/pdf)']) {
      expect(docHint(doc)).toBe('falta, subilo y aprobalo en Documentos')
    }
    expect(FIELD_HINT).toBe('falta, cargalo')
  })
})

describe('expiredDocHint', () => {
  it('dice que venció y cuándo (dd/mm, como «vence el 12/11» de la renovación), y cómo se renueva', () => {
    expect(expiredDocHint('2026-11-12')).toBe(
      'venció el 12/11, subí uno nuevo y aprobalo en Documentos',
    )
    expect(expiredDocHint('2027-01-05')).toBe(
      'venció el 05/01, subí uno nuevo y aprobalo en Documentos',
    )
  })
})
