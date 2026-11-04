import { describe, expect, it } from 'vitest'
import {
  CHINA_FORMULA_KEYS,
  DEALER_FORMULA_KEYS,
  PRESENTATION_KEYS,
  RATE_KEYS,
  USA_FORMULA_KEYS,
} from '@/features/configuracion/lib/quote-formula'
import {
  CHINA_FORMULA_BANDS,
  CHINA_FORMULA_ROWS,
  DEALER_FORMULA_BANDS,
  DEALER_FORMULA_ROWS,
  USA_FORMULA_BANDS,
  USA_FORMULA_ROWS,
  defaultSampleUnit,
  findFormulaRow,
  type FormulaBand,
  type FormulaRow,
} from '@/features/configuracion/lib/quote-formula-rows'
import type { QuoteSettingKey } from '@/features/configuracion/lib/quote-settings'

const ORIGENES: readonly {
  source: 'usa' | 'china' | 'dealer'
  keys: readonly QuoteSettingKey[]
  bands: readonly FormulaBand[]
  rows: readonly FormulaRow[]
}[] = [
  {
    source: 'usa',
    keys: USA_FORMULA_KEYS,
    bands: USA_FORMULA_BANDS,
    rows: USA_FORMULA_ROWS,
  },
  {
    source: 'china',
    keys: CHINA_FORMULA_KEYS,
    bands: CHINA_FORMULA_BANDS,
    rows: CHINA_FORMULA_ROWS,
  },
  {
    source: 'dealer',
    keys: DEALER_FORMULA_KEYS,
    bands: DEALER_FORMULA_BANDS,
    rows: DEALER_FORMULA_ROWS,
  },
]

const paramRows = (rows: readonly FormulaRow[]) =>
  rows.filter((row) => row.kind === 'param')

describe.each(ORIGENES)(
  'filas de fórmula de $source',
  ({ keys, bands, rows }) => {
    it('tiene una única fila editable por cada clave versionable del origen', () => {
      // Mismo espíritu que `AllQuoteSettingKeysClassified`, pero en runtime:
      // las filas son datos, no tipos, así que la cobertura se chequea acá.
      const editadas = paramRows(rows).map((row) => row.settingKey)
      expect([...editadas].sort()).toEqual([...keys].sort())
    })

    it('no edita ninguna clave que no pertenezca a la fórmula de este origen', () => {
      const permitidas = new Set<string>(keys)
      const prohibidas = new Set<string>([...RATE_KEYS, ...PRESENTATION_KEYS])
      for (const row of paramRows(rows)) {
        expect(permitidas.has(row.settingKey)).toBe(true)
        expect(prohibidas.has(row.settingKey)).toBe(false)
      }
    })

    it('no declara ningún precedente que apunte a una fila inexistente', () => {
      const ids = new Set(rows.map((row) => row.id))
      for (const row of rows) {
        for (const precedent of row.precedents) {
          expect(
            ids.has(precedent),
            `la fila "${row.id}" declara el precedente inexistente "${precedent}"`,
          ).toBe(true)
        }
      }
    })

    it('no repite ids de fila', () => {
      const ids = rows.map((row) => row.id)
      expect(new Set(ids).size).toBe(ids.length)
    })

    it('ninguna fila se declara precedente de sí misma', () => {
      for (const row of rows) {
        expect(row.precedents).not.toContain(row.id)
      }
    })

    it('las filas de tipo de cambio sólo usan claves de RATE_KEYS', () => {
      for (const row of rows) {
        if (row.kind === 'rate') {
          expect(RATE_KEYS).toContain(row.rateKey)
        }
      }
    })

    it('cada fila tiene descripción y fórmula corta no vacías', () => {
      for (const row of rows) {
        expect(row.description.trim().length).toBeGreaterThan(0)
        expect(row.formula.trim().length).toBeGreaterThan(0)
      }
    })

    it('las filas aplanadas son exactamente las de las bandas, en orden', () => {
      expect(rows).toEqual(bands.flatMap((band) => band.rows))
      for (const band of bands) {
        expect(band.title.trim().length).toBeGreaterThan(0)
        expect(band.rows.length).toBeGreaterThan(0)
      }
    })
  },
)

describe('defaultSampleUnit', () => {
  it('Compra dealer USA arranca con el contenedor de 20 pies, el precio y el valor tabla', () => {
    expect(defaultSampleUnit('dealer')).toEqual({
      container: 20,
      dealer_price: 65000,
      table_value: 52000,
    })
  })

  it('deriva la unidad de ejemplo de USA de sus propias filas sandbox', () => {
    expect(defaultSampleUnit('usa')).toEqual({
      auction: 32900,
      fob_or_msrp: 41610,
      crane: 1350,
      transport: 3700,
    })
  })

  it('China sólo aporta la compra: el transporte queda en el default del motor', () => {
    expect(defaultSampleUnit('china')).toEqual({ fob_or_msrp: 27500 })
  })

  it('Oficina no tiene filas: no versiona ningún parámetro', () => {
    expect(defaultSampleUnit('office')).toEqual({})
    expect(findFormulaRow('office', 'cif')).toBeUndefined()
  })
})

describe('findFormulaRow', () => {
  it('encuentra una fila por id dentro de su origen', () => {
    expect(findFormulaRow('usa', 'cif')?.label).toBe('Valor CIF')
    expect(findFormulaRow('china', 'gruaChina')?.label).toBe('Grúa')
  })

  it('no cruza orígenes: las filas de China no existen en USA', () => {
    expect(findFormulaRow('usa', 'compra')).toBeUndefined()
    expect(findFormulaRow('china', 'remate')).toBeUndefined()
  })
})
