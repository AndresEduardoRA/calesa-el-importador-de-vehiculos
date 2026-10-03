import { describe, expect, it } from 'vitest'
import {
  EMPTY_STOCK_MOVE,
  parsePriceText,
  toMoveParams,
  validateStockMove,
  validateSurplusNote,
  type StockMoveForm,
} from './stock'

const form = (patch: Partial<StockMoveForm>): StockMoveForm => ({
  ...EMPTY_STOCK_MOVE,
  ...patch,
})

describe('parsePriceText', () => {
  it('vacío es sin precio; números con coma o punto; miles con punto', () => {
    expect(parsePriceText('')).toBeNull()
    expect(parsePriceText('  ')).toBeNull()
    expect(parsePriceText('70')).toBe(70)
    expect(parsePriceText('70.5')).toBe(70.5)
    expect(parsePriceText('70,5')).toBe(70.5)
    expect(parsePriceText('1.234,50')).toBe(1234.5)
    expect(parsePriceText('0')).toBe(0)
  })

  it('lo que no es un número, o es negativo, es inválido', () => {
    expect(parsePriceText('abc')).toBe('invalid')
    expect(parsePriceText('-1')).toBe('invalid')
    expect(parsePriceText('1e5')).toBe('invalid')
    expect(parsePriceText('1,2,3')).toBe('invalid')
  })
})

describe('validateStockMove', () => {
  it('reasignar pide el proyecto, no el precio', () => {
    expect(validateStockMove(form({}))).toBe(
      'Elegí el proyecto al que se reasigna.',
    )
    expect(validateStockMove(form({ targetProjectId: 'p1' }))).toBeNull()
  })

  it('una venta suelta nueva pide el cliente y el precio', () => {
    expect(validateStockMove(form({ mode: 'sale-new' }))).toBe(
      'Escribí el nombre del cliente de la venta.',
    )
    expect(
      validateStockMove(form({ mode: 'sale-new', clientName: 'Ana' })),
    ).toBe('Poné el precio de la venta.')
    expect(
      validateStockMove(
        form({ mode: 'sale-new', clientName: 'Ana', price: '70' }),
      ),
    ).toBeNull()
  })

  it('una venta suelta existente pide elegirla y poner el precio', () => {
    expect(validateStockMove(form({ mode: 'sale-existing' }))).toBe(
      'Elegí la venta suelta a la que se suma.',
    )
    expect(
      validateStockMove(
        form({ mode: 'sale-existing', targetProjectId: 'c1', price: '' }),
      ),
    ).toBe('Poné el precio de la venta.')
  })

  it('un precio ilegible se rechaza aunque sea opcional', () => {
    expect(
      validateStockMove(form({ targetProjectId: 'p1', price: 'mucho' })),
    ).toBe('El precio no es un número válido.')
  })

  it('una nota demasiado larga se rechaza', () => {
    expect(
      validateStockMove(
        form({ targetProjectId: 'p1', note: 'x'.repeat(1001) }),
      ),
    ).toMatch(/hasta 1000/)
  })
})

describe('toMoveParams', () => {
  it('reasignar: el proyecto, y la nota o el precio sólo si se escribieron', () => {
    expect(toMoveParams(form({ targetProjectId: 'p1' }))).toEqual({
      p_target_project_id: 'p1',
    })
    expect(
      toMoveParams(
        form({
          targetProjectId: 'p1',
          note: ' va al auto ',
          price: '55',
          currency: 'BOB',
        }),
      ),
    ).toEqual({
      p_target_project_id: 'p1',
      p_note: 'va al auto',
      p_price: 55,
      p_price_currency: 'BOB',
    })
  })

  it('venta suelta nueva: el cliente (y su teléfono si hay), sin proyecto', () => {
    expect(
      toMoveParams(
        form({
          mode: 'sale-new',
          clientName: ' Ana ',
          clientPhone: ' 700 ',
          price: '70',
          currency: 'BOB',
          targetProjectId: 'sobra',
        }),
      ),
    ).toEqual({
      p_new_client_name: 'Ana',
      p_new_client_phone: '700',
      p_price: 70,
      p_price_currency: 'BOB',
    })
    expect(
      toMoveParams(form({ mode: 'sale-new', clientName: 'Ana', price: '1' })),
    ).not.toHaveProperty('p_new_client_phone')
  })

  it('venta suelta existente: el proyecto, sin cliente nuevo', () => {
    const p = toMoveParams(
      form({ mode: 'sale-existing', targetProjectId: 'c1', price: '9' }),
    )
    expect(p).toEqual({
      p_target_project_id: 'c1',
      p_price: 9,
      p_price_currency: 'USD',
    })
  })
})

describe('validateSurplusNote', () => {
  it('la nota es obligatoria, se recorta y tiene tope', () => {
    expect(validateSurplusNote('   ')).toMatchObject({ ok: false })
    expect(validateSurplusNote(' no lo quiso ')).toEqual({
      ok: true,
      note: 'no lo quiso',
    })
    expect(validateSurplusNote('x'.repeat(1001))).toMatchObject({ ok: false })
  })
})
