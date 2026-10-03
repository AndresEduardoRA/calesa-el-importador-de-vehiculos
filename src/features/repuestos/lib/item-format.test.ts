import { describe, expect, it } from 'vitest'
import { formatFieldValue, formatMoney, optionLabel } from './item-format'
import { itemField } from './item-fields'

const OPTIONS = [
  { value: 'a', label: 'Maersk' },
  { value: 'b', label: 'MSC' },
]

describe('formatFieldValue', () => {
  it('un valor vacío no dibuja nada', () => {
    const def = itemField('tracking')!
    expect(formatFieldValue(def, null, [])).toBeNull()
    expect(formatFieldValue(def, '', [])).toBeNull()
  })

  it('el texto y la cantidad se escriben tal cual', () => {
    expect(formatFieldValue(itemField('tracking')!, '9400', [])).toBe('9400')
    expect(formatFieldValue(itemField('quantity')!, 3, [])).toBe('3')
  })

  it('el precio lleva dos decimales y no lleva símbolo', () => {
    expect(formatFieldValue(itemField('price')!, 23.5, [])).toBe(
      formatMoney(23.5),
    )
    expect(formatMoney(23.5)).toMatch(/23[,.]50$/)
    expect(formatFieldValue(itemField('price')!, 0, [])).toBe(formatMoney(0))
  })

  it('la moneda del precio se escribe tal cual (USD o BOB), en su propia celda', () => {
    expect(formatFieldValue(itemField('priceCurrency')!, 'BOB', [])).toBe('BOB')
    expect(formatFieldValue(itemField('priceCurrency')!, 'USD', [])).toBe('USD')
  })

  it('una fecha ISO se escribe como día, mes y año, sin correrse un día', () => {
    expect(formatFieldValue(itemField('eta')!, '2026-10-05', [])).toMatch(
      /^05 oct\.? 2026$/,
    )
  })

  it('un selector muestra el nombre de la opción; una opción que ya no está, nada', () => {
    const def = itemField('carrier')!
    expect(formatFieldValue(def, 'b', OPTIONS)).toBe('MSC')
    expect(formatFieldValue(def, 'zzz', OPTIONS)).toBeNull()
  })
})

describe('optionLabel', () => {
  it('sólo resuelve ids de texto', () => {
    expect(optionLabel(OPTIONS, 'a')).toBe('Maersk')
    expect(optionLabel(OPTIONS, 3)).toBeNull()
    expect(optionLabel(OPTIONS, null)).toBeNull()
  })
})
