import { describe, expect, it } from 'vitest'
import { phaseLockHint, phaseLockHintFor } from './phase-lock'

const lock = {
  phaseName: 'Embarcado (naviera)',
  fieldKeys: ['transport.carrier', 'vehicle.vin'],
}

describe('phaseLockHintFor', () => {
  it('avisa un campo que la fase pide y que hoy tiene valor, con el nombre de la fase', () => {
    expect(phaseLockHintFor(lock, 'transport.carrier', true)).toBe(
      phaseLockHint('Embarcado (naviera)'),
    )
    expect(phaseLockHint('Embarcado (naviera)')).toBe(
      'Lo pide la fase «Embarcado (naviera)»: no se puede dejar vacío.',
    )
  })

  it('no avisa un campo que la fase no pide', () => {
    expect(phaseLockHintFor(lock, 'transport.eta', true)).toBeUndefined()
  })

  it('no avisa un campo vacío: lo que ya estaba fuera de regla se sigue editando', () => {
    expect(phaseLockHintFor(lock, 'transport.carrier', false)).toBeUndefined()
  })

  it('sin fase que mantener (sin lock) no avisa nada', () => {
    expect(phaseLockHintFor(null, 'transport.carrier', true)).toBeUndefined()
    expect(
      phaseLockHintFor(undefined, 'transport.carrier', true),
    ).toBeUndefined()
  })
})
