import { describe, expect, it } from 'vitest'
import { buildStateTargetBlockedReasons } from './blocked-reasons'

const targets = [
  { id: 'a', name: 'En patio' },
  { id: 'b', name: 'Entregado' },
  { id: 'c', name: 'Libre' },
]

describe('buildStateTargetBlockedReasons', () => {
  it('lo que la pantalla puede leer se dice como siempre: «Falta A y B para entrar a X»', () => {
    const r = buildStateTargetBlockedReasons({
      targets,
      missingRequirementsByState: {
        a: ['DUI'],
        b: ['Naviera', 'Repuestos en «Instalado» (llegaron 2 de 3)'],
      },
      preview: new Map(),
    })
    expect(r.changer).toEqual({
      a: 'Falta DUI para entrar a En patio',
      b: 'Falta Naviera y Repuestos en «Instalado» (llegaron 2 de 3) para entrar a Entregado',
    })
    expect(r.stepper).toEqual({
      a: 'Falta: DUI',
      b: 'Falta: Naviera, Repuestos en «Instalado» (llegaron 2 de 3)',
    })
  })

  it('un destino que la pantalla no vio frenado pero la base rechazaría entra con el mensaje de la base, tal cual', () => {
    const message =
      'Faltan datos obligatorios para "Entregado": Naviera. Faltan esperas obligatorias: Repuestos en «Instalado» (llegaron 2 de 3)'
    const r = buildStateTargetBlockedReasons({
      targets,
      // Sin acceso al vehículo: la lectura vino vacía.
      missingRequirementsByState: {},
      preview: new Map([['b', message]]),
    })
    expect(r.changer).toEqual({ b: message })
    expect(r.stepper).toEqual({ b: message })
  })

  it('manda lo que la pantalla leyó: el preview no pisa un motivo que ya tenía', () => {
    const r = buildStateTargetBlockedReasons({
      targets,
      missingRequirementsByState: { a: ['DUI'] },
      preview: new Map([['a', 'otro mensaje']]),
    })
    expect(r.changer['a']).toBe('Falta DUI para entrar a En patio')
  })

  it('un destino sin motivo en ninguna de las dos fuentes queda habilitado (no aparece)', () => {
    const r = buildStateTargetBlockedReasons({
      targets,
      missingRequirementsByState: { a: [] },
      preview: new Map(),
    })
    expect(r.changer).toEqual({})
    expect(r.stepper).toEqual({})
  })

  it('el preview de un destino que no es objetivo de la lista no aparece', () => {
    const r = buildStateTargetBlockedReasons({
      targets,
      missingRequirementsByState: {},
      preview: new Map([['zzz', 'x']]),
    })
    expect(r.changer).toEqual({})
  })
})
