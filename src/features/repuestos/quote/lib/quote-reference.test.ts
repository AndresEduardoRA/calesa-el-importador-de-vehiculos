import { describe, expect, it } from 'vitest'
import { referenceBoxRates, referenceBrackets } from './quote-reference'
import { planillaSnapshot } from './quote-fixtures'

describe('la referencia lateral', () => {
  const s = planillaSnapshot()

  it('los tramos: el primero «0 – 100» (incluye el 0) y los demás «> 100 – 300»', () => {
    const rows = referenceBrackets(s)
    expect(rows).toHaveLength(10)
    expect(rows[0]).toEqual({ label: '0 – 100', amount: 30 })
    expect(rows[1]).toEqual({ label: '> 100 – 300', amount: 40 })
    expect(rows[9]).toEqual({ label: '> 5.000 – 6.000', amount: 600 })
  })

  it('ordena los tramos aunque lleguen desordenados', () => {
    const shuffled = { ...s, brackets: [...s.brackets].reverse() }
    expect(referenceBrackets(shuffled).map((r) => r.amount)).toEqual(
      referenceBrackets(s).map((r) => r.amount),
    )
  })

  it('las cajas por tipo, por nombre', () => {
    expect(referenceBoxRates(s).map((r) => r.partTypeName)).toEqual([
      'Fender',
      'Parachoque',
    ])
  })
})
