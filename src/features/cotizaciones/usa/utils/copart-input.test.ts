import { describe, expect, it } from 'vitest'
import { normalizeCopartInput } from './copart-input'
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

  it('rechaza URLs que no son de copart.com ni iaai.com', () => {
    const result = normalizeCopartInput('https://www.google.com/search?q=x')
    expect('error' in result).toBe(true)
  })

  it('rechaza texto que no es ni URL ni número de lote', () => {
    const result = normalizeCopartInput('toyota corolla 2020')
    expect('error' in result).toBe(true)
  })

  it('rechaza entrada vacía', () => {
    const result = normalizeCopartInput('   ')
    expect('error' in result).toBe(true)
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
