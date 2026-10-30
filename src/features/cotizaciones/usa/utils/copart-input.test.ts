import { describe, expect, it } from 'vitest'
import { sourceKeyFromUrl } from '@/features/vehiculos/lib/source-key'
import { manualVehicleSeed, normalizeCopartInput } from './copart-input'
import { extractLot } from './index'

describe('normalizeCopartInput', () => {
  it('solo número de lote: no hay original que persistir', () => {
    const result = normalizeCopartInput('12345678')
    expect(result).toEqual({ lot: '12345678' })
  })

  it('tolera espacios/guiones en el número de lote', () => {
    const result = normalizeCopartInput('1234 5678')
    expect(result).toEqual({ lot: '12345678' })
  })

  it('URL de copart.com: el original viaja completo, tal cual', () => {
    const url = 'https://www.copart.com/lot/12345678'
    const result = normalizeCopartInput(url)
    expect(result).toEqual({ lot: '12345678', original: url })
  })

  it('URL de copart.com con parámetros de tracking: no se reescribe', () => {
    const url =
      'https://www.copart.com/lot/12345678?utm_source=email&session=abc123'
    const result = normalizeCopartInput(url)
    expect(result).toEqual({ lot: '12345678', original: url })
  })

  it('recorta solo espacios/saltos de línea de los bordes', () => {
    const url = '  \nhttps://www.copart.com/lot/12345678?ref=xyz\n  '
    const result = normalizeCopartInput(url)
    expect(result).toEqual({
      lot: '12345678',
      original: 'https://www.copart.com/lot/12345678?ref=xyz',
    })
  })

  it('URL de iaai.com: se acepta igual que copart.com (apibara.tech cubre ambas)', () => {
    const url = 'https://www.iaai.com/VehicleDetail/12345678'
    const result = normalizeCopartInput(url)
    expect(result).toEqual({ lot: '12345678', original: url })
  })

  it('URL de copart.com sin esquema: se antepone https:// en original', () => {
    const result = normalizeCopartInput('copart.com/lot/12345678')
    expect(result).toEqual({
      lot: '12345678',
      original: 'https://copart.com/lot/12345678',
    })
  })

  it('URL de copart.com sin esquema, con www: se antepone https:// en original', () => {
    const result = normalizeCopartInput('www.copart.com/lot/12345678')
    expect(result).toEqual({
      lot: '12345678',
      original: 'https://www.copart.com/lot/12345678',
    })
  })

  it('URL de iaai.com sin esquema: se antepone https:// en original', () => {
    const result = normalizeCopartInput('iaai.com/VehicleDetail/12345678')
    expect(result).toEqual({
      lot: '12345678',
      original: 'https://iaai.com/VehicleDetail/12345678',
    })
  })

  it('URL de iaai.com sin esquema, con www: se antepone https:// en original', () => {
    const result = normalizeCopartInput('www.iaai.com/VehicleDetail/12345678')
    expect(result).toEqual({
      lot: '12345678',
      original: 'https://www.iaai.com/VehicleDetail/12345678',
    })
  })

  it('pegar dos veces la misma URL sin esquema (source_url ahora absoluto): se reconoce como el mismo listado', () => {
    const guardado = normalizeCopartInput('copart.com/lot/12345678')
    const pegadoDeNuevo = normalizeCopartInput(
      'www.copart.com/lot/12345678?utm_source=email',
    )
    if (
      !('lot' in guardado) ||
      !guardado.original ||
      !('lot' in pegadoDeNuevo) ||
      !pegadoDeNuevo.original
    ) {
      throw new Error('se esperaba original en ambos resultados')
    }
    expect(sourceKeyFromUrl(guardado.original)).toBe('copart:12345678')
    expect(sourceKeyFromUrl(pegadoDeNuevo.original)).toBe(
      sourceKeyFromUrl(guardado.original),
    )
  })

  it('una URL de IAAI con sufijo ~US y query resuelve al itemID de siempre y a la misma clave', () => {
    const result = normalizeCopartInput(
      'http://iaai.com/vehicledetail/45862440~US?rd=1',
    )
    expect(result).toEqual({
      lot: '45862440',
      original: 'http://iaai.com/vehicledetail/45862440~US?rd=1',
    })
    expect(sourceKeyFromUrl('original' in result ? result.original : '')).toBe(
      'iaai:45862440',
    )
  })

  it('rechaza URLs que no son de copart.com ni iaai.com', () => {
    const result = normalizeCopartInput('https://www.google.com/search?q=x')
    expect(result).toEqual({
      error: 'Solo se admiten enlaces de copart.com o iaai.com.',
      code: 'unsupported_host',
    })
  })

  it('un acortador es una plataforma no soportada, no un lote ilegible', () => {
    const result = normalizeCopartInput('https://bit.ly/3xYz')
    expect('error' in result && result.code).toBe('unsupported_host')
  })

  it('una URL de búsqueda de Copart no es la de un lote', () => {
    const result = normalizeCopartInput(
      'https://www.copart.com/lotSearchResults/?query=honda',
    )
    expect(result).toEqual({
      error: 'No se pudo leer el número de lote del enlace.',
      code: 'no_lot_in_url',
    })
  })

  it('rechaza texto que no es ni URL ni número de lote', () => {
    const result = normalizeCopartInput('toyota corolla 2020')
    expect('error' in result && result.code).toBe('not_a_lot')
  })

  it('un lote de menos de 6 dígitos no es un lote válido', () => {
    const result = normalizeCopartInput('12345')
    expect('error' in result && result.code).toBe('not_a_lot')
  })

  it('rechaza entrada vacía', () => {
    const result = normalizeCopartInput('   ')
    expect('error' in result && result.code).toBe('empty')
  })
})

describe('extractLot', () => {
  it('extrae el lote de una URL de copart.com', () => {
    expect(extractLot('https://www.copart.com/lot/12345678')).toBe('12345678')
  })

  it('extrae el lote de un query param ?lot=', () => {
    expect(extractLot('https://example.com/x?lot=12345678')).toBe('12345678')
  })

  it('extrae el lote de una URL de IAAI (/VehicleDetail/)', () => {
    expect(extractLot('https://www.iaai.com/VehicleDetail/12345678')).toBe(
      '12345678',
    )
  })

  it('sin patrón reconocido: devuelve el input recortado tal cual', () => {
    expect(extractLot('  12345678  ')).toBe('12345678')
  })
})

describe('manualVehicleSeed', () => {
  it('Copart: el número de la URL es el lote y la URL viaja con su esquema', () => {
    expect(manualVehicleSeed('copart.com/lot/12345678')).toEqual({
      lot: '12345678',
      sourceUrl: 'https://copart.com/lot/12345678',
    })
  })

  it('IAAI: el campo Lote queda vacío (el número de la URL es el itemID, no el lote)', () => {
    expect(
      manualVehicleSeed('https://www.iaai.com/VehicleDetail/45862440~US'),
    ).toEqual({
      lot: '',
      sourceUrl: 'https://www.iaai.com/VehicleDetail/45862440~US',
    })
  })

  it('IAAI sin esquema: la URL se guarda igual con https:// (antes quedaba sin source_url ni plataforma)', () => {
    expect(manualVehicleSeed('iaai.com/VehicleDetail/45862440~US')).toEqual({
      lot: '',
      sourceUrl: 'https://iaai.com/VehicleDetail/45862440~US',
    })
  })

  it('un lote suelto siembra el lote y no inventa una URL', () => {
    expect(manualVehicleSeed(' 45364479 ')).toEqual({
      lot: '45364479',
      sourceUrl: undefined,
    })
  })

  it('un enlace que no es de un lote no siembra el campo obligatorio con la URL entera', () => {
    expect(
      manualVehicleSeed('https://www.copart.com/lotSearchResults/?query=honda'),
    ).toEqual({
      lot: '',
      sourceUrl: 'https://www.copart.com/lotSearchResults/?query=honda',
    })
  })

  it('texto libre: ni lote ni URL', () => {
    expect(manualVehicleSeed('toyota corolla 2020')).toEqual({
      lot: '',
      sourceUrl: undefined,
    })
  })
})
