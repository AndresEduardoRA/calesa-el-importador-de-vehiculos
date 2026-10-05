import { describe, expect, it } from 'vitest'
import { outOfRuleUnseenNote } from './phase-out-of-rule'

/**
 * «Fuera de regla» junto a «N están acá» (H3, el criterio común de los arreglos de pantalla: ningún
 * conteo que contradiga a la lista de al lado). Cuando quien mira no ve a todos los de la fase, la
 * lista lo dice, sin nombrarlos ni contarlos más allá del número de «están acá».
 */
describe('outOfRuleUnseenNote', () => {
  it('sin la clave de leer el flujo dice que hay N que no ve, con el MISMO número de «están acá»', () => {
    expect(outOfRuleUnseenNote('china', 'none', 5)).toBe(
      'Hay 5 unidades acá que no ves con tus permisos: esta lista no puede decir si cumplen lo que pide la fase.',
    )
    expect(outOfRuleUnseenNote('parts', 'none', 1)).toContain('Hay 1 repuesto')
  })

  it('en USA, que ve los suyos, dice que puede haber otros, sin ningún número', () => {
    const note = outOfRuleUnseenNote('usa', 'some', 7)
    expect(note).toContain('puede haber más vehículos acá que no ves')
    expect(note).not.toMatch(/\d/)
  })

  it('viendo todo, o sin nadie en la fase, no dice nada', () => {
    expect(outOfRuleUnseenNote('china', 'all', 5)).toBeNull()
    expect(outOfRuleUnseenNote('china', 'none', 0)).toBeNull()
    expect(outOfRuleUnseenNote('usa', 'some', 0)).toBeNull()
  })
})
