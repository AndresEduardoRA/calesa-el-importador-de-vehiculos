import { describe, expect, it } from 'vitest'
import { diffFormulaParams } from './formula-diff'

describe('diffFormulaParams', () => {
  it('marca sin cambios dos objetos iguales', () => {
    const rows = diffFormulaParams(
      { quote_flete: 900, quote_ga_percent: 0.1 },
      { quote_flete: 900, quote_ga_percent: 0.1 },
    )
    expect(rows.every((r) => !r.changed)).toBe(true)
  })

  it('detecta la clave que cambió y deja las demás sin marcar', () => {
    const rows = diffFormulaParams(
      { quote_flete: 900, quote_ga_percent: 0.1 },
      { quote_flete: 900, quote_ga_percent: 0.05 },
    )
    const changed = rows.filter((r) => r.changed)
    expect(changed).toHaveLength(1)
    expect(changed[0]).toEqual({
      key: 'quote_ga_percent',
      before: 0.1,
      after: 0.05,
      changed: true,
    })
  })

  it('trata `before` null/undefined como "sin versión anterior" — todo lo presente en `after` cuenta como cambiado', () => {
    const rows = diffFormulaParams(null, { quote_flete: 900 })
    expect(rows).toEqual([
      { key: 'quote_flete', before: undefined, after: 900, changed: true },
    ])

    const rowsUndefined = diffFormulaParams(undefined, { quote_flete: 900 })
    expect(rowsUndefined[0]?.changed).toBe(true)
  })

  it('una clave que sólo está en `before` aparece con `after: undefined` y marcada como cambiada', () => {
    const rows = diffFormulaParams({ quote_flete: 900 }, {})
    expect(rows).toEqual([
      { key: 'quote_flete', before: 900, after: undefined, changed: true },
    ])
  })

  it('devuelve las filas ordenadas por clave, sin importar el orden de entrada', () => {
    const rows = diffFormulaParams(
      { quote_utility: 20, quote_flete: 900 },
      { quote_utility: 20, quote_flete: 900 },
    )
    expect(rows.map((r) => r.key)).toEqual(['quote_flete', 'quote_utility'])
  })

  it('no confunde 0 con "sin valor": una clave en 0 en ambos lados no se marca como cambiada', () => {
    const rows = diffFormulaParams(
      { quote_hybrid_export_cost: 0 },
      { quote_hybrid_export_cost: 0 },
    )
    expect(rows[0]).toEqual({
      key: 'quote_hybrid_export_cost',
      before: 0,
      after: 0,
      changed: false,
    })
  })
})
