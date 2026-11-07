import { describe, expect, it } from 'vitest'
import { findLeaks } from '../../e2e/fixtures/leaks'

const spec = { literals: ['NOTA-NO-SALE'], amounts: [47531] }

describe('findLeaks: montos', () => {
  it('un UUID que termina en el monto no es una fuga', () => {
    const t = 'quote:a9cef840-cd96-4c70-b083-4538cb347531'
    expect(findLeaks(t, spec)).toEqual([])
  })

  it('un UUID que contiene el monto en cualquier posición no es una fuga', () => {
    expect(findLeaks('id=47531abc-cd96-4c70-b083-4538cb340000', spec)).toEqual(
      [],
    )
    expect(findLeaks('4538cb347531-x', spec)).toEqual([])
  })

  it('el monto dentro de un hex o de un número más largo no es una fuga', () => {
    expect(findLeaks('token=deadbeef47531cafe', spec)).toEqual([])
    expect(findLeaks('"n":1475319', spec)).toEqual([])
    expect(findLeaks('"n":475310', spec)).toEqual([])
    expect(findLeaks('a47531', spec)).toEqual([])
  })

  it('el monto como valor JSON es una fuga', () => {
    expect(findLeaks('{"dealer_price_new_usd":47531}', spec)).toEqual(['47531'])
    expect(findLeaks('"p":47531,"q":1', spec)).toEqual(['47531'])
    expect(findLeaks('"p":47531.5', spec)).toEqual(['47531'])
  })

  it('el monto como número suelto en el payload RSC o en texto visible es una fuga', () => {
    expect(findLeaks('1:["$","span",null,{"children":47531}]', spec)).toEqual([
      '47531',
    ])
    expect(findLeaks('Precio 47531 USD', spec)).toEqual(['47531'])
    expect(findLeaks('<td>$47531</td>', spec)).toEqual(['47531'])
  })

  it('el monto formateado como lo muestra la pantalla es una fuga', () => {
    expect(findLeaks('US$ 47,531', spec)).toEqual(['47,531'])
    expect(findLeaks('US$ 47.531', spec)).toEqual(['47.531'])
    expect(findLeaks('<b>$47,531.00</b>', spec)).toEqual(['47,531'])
  })

  it('el formateado dentro de otro número más largo no es una fuga', () => {
    expect(findLeaks('147,531', spec)).toEqual([])
    expect(findLeaks('47,5312', spec)).toEqual([])
  })

  it('funciona con cualquier valor, no sólo con el sembrado', () => {
    const s = { literals: [], amounts: [1234567] }
    expect(findLeaks('x-9a1234567', s)).toEqual([])
    expect(findLeaks('"p":1234567', s)).toEqual(['1234567'])
    expect(findLeaks('$1,234,567', s)).toEqual(['1,234,567'])
    expect(findLeaks('1.234.567 USD', s)).toEqual(['1.234.567'])
  })
})

describe('findLeaks: literales', () => {
  it('un literal se busca como subcadena', () => {
    expect(findLeaks('xx NOTA-NO-SALE yy', spec)).toEqual(['NOTA-NO-SALE'])
    expect(findLeaks('nada', spec)).toEqual([])
  })
})
