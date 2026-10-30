import { describe, expect, it } from 'vitest'
import { SOURCE_KEY_CASES } from './source-key.cases'
import { auctionLotOf, listingIdOf, sourceKeyFromUrl } from './source-key'

describe('sourceKeyFromUrl', () => {
  it.each(SOURCE_KEY_CASES)('$note', ({ input, key }) => {
    expect(sourceKeyFromUrl(input)).toBe(key)
  })

  it('no explota con undefined', () => {
    expect(sourceKeyFromUrl(undefined)).toBeNull()
  })

  it('las formas distintas del mismo listado dan la misma clave', () => {
    const forms = [
      'https://www.copart.com/lot/51015256',
      'http://copart.com/lot/51015256/',
      'copart.com/lot/51015256/2019-honda-civic?intcmp=x',
      'HTTPS://WWW.COPART.COM/LOT/51015256#fotos',
    ]
    expect(new Set(forms.map((f) => sourceKeyFromUrl(f))).size).toBe(1)
  })

  it('un lote de Copart y un itemID de IAAI con el mismo número NO colisionan', () => {
    expect(sourceKeyFromUrl('https://www.copart.com/lot/45862440')).toBe(
      'copart:45862440',
    )
    expect(
      sourceKeyFromUrl('https://www.iaai.com/VehicleDetail/45862440'),
    ).toBe('iaai:45862440')
  })
})

describe('listingIdOf', () => {
  it('devuelve lo que sigue a la plataforma', () => {
    expect(listingIdOf('copart:12345678')).toBe('12345678')
    expect(listingIdOf('iaai:45862440')).toBe('45862440')
  })
})

describe('auctionLotOf', () => {
  it('Copart: el número de la URL es el lote', () => {
    expect(
      auctionLotOf({
        lot: '12345678',
        original: 'https://www.copart.com/lot/12345678',
      }),
    ).toBe('12345678')
  })

  it('IAAI con URL: el número es el itemID, no el lote', () => {
    expect(
      auctionLotOf({
        lot: '45862440',
        original: 'https://www.iaai.com/VehicleDetail/45862440~US',
      }),
    ).toBeNull()
  })

  it('un número suelto, sin URL, es un lote (de cualquiera de las dos)', () => {
    expect(auctionLotOf({ lot: '45364479' })).toBe('45364479')
  })

  it('una URL que no es de ninguna subasta no quita el lote', () => {
    expect(
      auctionLotOf({ lot: '12345678', original: 'https://x.com/lot/12345678' }),
    ).toBe('12345678')
  })
})
