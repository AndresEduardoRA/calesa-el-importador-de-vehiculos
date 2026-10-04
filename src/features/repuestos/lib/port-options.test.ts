import { describe, expect, it } from 'vitest'
import { portSelectOptions } from './port-options'

const NAMES = new Map([
  ['a', 'Alfa'],
  ['b', 'Beta'],
  ['z', 'Zeta'],
])

describe('portSelectOptions', () => {
  it('sin oferta ni uso: nada que mostrar', () => {
    expect(portSelectOptions([], new Set(), NAMES)).toEqual([])
  })

  it('ofrece lo que ofrece el flujo, con su nombre', () => {
    expect(
      portSelectOptions([{ id: 'a', name: 'Alfa' }], new Set(), NAMES),
    ).toEqual([{ value: 'a', label: 'Alfa' }])
  })

  it('un puerto guardado que sigue en la oferta no se duplica', () => {
    expect(
      portSelectOptions([{ id: 'a', name: 'Alfa' }], new Set(['a']), NAMES),
    ).toEqual([{ value: 'a', label: 'Alfa' }])
  })

  it('un puerto guardado que salió de la oferta se re-agrega, nombrado y ordenado', () => {
    expect(
      portSelectOptions(
        [
          { id: 'a', name: 'Alfa' },
          { id: 'z', name: 'Zeta' },
        ],
        new Set(['b']),
        NAMES,
      ),
    ).toEqual([
      { value: 'a', label: 'Alfa' },
      { value: 'b', label: 'Beta' },
      { value: 'z', label: 'Zeta' },
    ])
  })

  it('quien sólo lee (sin oferta) igual ve el nombre de lo guardado', () => {
    expect(portSelectOptions([], new Set(['b']), NAMES)).toEqual([
      { value: 'b', label: 'Beta' },
    ])
  })

  it('un id que no se puede nombrar no se inventa', () => {
    expect(portSelectOptions([], new Set(['x']), NAMES)).toEqual([])
  })
})
