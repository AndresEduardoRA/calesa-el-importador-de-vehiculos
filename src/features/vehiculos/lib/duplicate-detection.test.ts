import { describe, expect, it } from 'vitest'
import {
  normalizedVinOrNull,
  pickOldest,
  pickSourceKeyMatch,
} from './duplicate-detection'

function row(id: string, lot: string, createdAt: string) {
  return { id, lot, created_at: createdAt }
}

describe('pickOldest', () => {
  it('sin filas: null', () => {
    expect(pickOldest([])).toBeNull()
  })

  it('con una sola fila: esa', () => {
    expect(pickOldest([row('a', '1', '2026-10-01T10:00:00Z')])?.id).toBe('a')
  })

  it('elige la más antigua sin importar el orden en que llegan', () => {
    const rows = [
      row('nueva', '3', '2026-10-03T10:00:00Z'),
      row('vieja', '1', '2026-10-01T10:00:00Z'),
      row('media', '2', '2026-10-02T10:00:00Z'),
    ]
    expect(pickOldest(rows)?.id).toBe('vieja')
    expect(pickOldest([...rows].reverse())?.id).toBe('vieja')
  })

  it('misma fecha: desempata por id, siempre el mismo', () => {
    const rows = [
      row('b', '2', '2026-10-01T10:00:00Z'),
      row('a', '1', '2026-10-01T10:00:00Z'),
    ]
    expect(pickOldest(rows)?.id).toBe('a')
    expect(pickOldest([...rows].reverse())?.id).toBe('a')
  })

  it('no muta el arreglo que recibe', () => {
    const rows = [
      row('b', '2', '2026-10-02T10:00:00Z'),
      row('a', '1', '2026-10-01T10:00:00Z'),
    ]
    pickOldest(rows)
    expect(rows.map((r) => r.id)).toEqual(['b', 'a'])
  })
})

describe('pickSourceKeyMatch', () => {
  it('sin filas: null', () => {
    expect(pickSourceKeyMatch('copart:12345678', [])).toBeNull()
  })

  it('Copart: la más antigua (el lote es el número de la URL, no hay fila «sembrada»)', () => {
    const rows = [
      row('nueva', '12345678', '2026-10-02T10:00:00Z'),
      row('vieja', '12345678', '2026-10-01T10:00:00Z'),
    ]
    expect(pickSourceKeyMatch('copart:12345678', rows)?.id).toBe('vieja')
  })

  it('IAAI: prefiere la fila cuyo lot NO es el itemID aunque sea más nueva', () => {
    // La manual del alta viejo (lot = itemID) y la scrapeada (lot = lot_number):
    // actualizar la manual desde el scrape chocaría con el índice (platform, lot).
    const rows = [
      row('manual', '45862440', '2026-10-01T10:00:00Z'),
      row('scrapeada', '45364479', '2026-10-02T10:00:00Z'),
    ]
    expect(pickSourceKeyMatch('iaai:45862440', rows)?.id).toBe('scrapeada')
    expect(pickSourceKeyMatch('iaai:45862440', [...rows].reverse())?.id).toBe(
      'scrapeada',
    )
  })

  it('IAAI: si todas llevan el itemID como lot, la más antigua', () => {
    const rows = [
      row('b', '45862440', '2026-10-02T10:00:00Z'),
      row('a', '45862440', '2026-10-01T10:00:00Z'),
    ]
    expect(pickSourceKeyMatch('iaai:45862440', rows)?.id).toBe('a')
  })

  it('IAAI: entre dos scrapeadas, la más antigua', () => {
    const rows = [
      row('b', '45364479', '2026-10-02T10:00:00Z'),
      row('a', '45111111', '2026-10-01T10:00:00Z'),
    ]
    expect(pickSourceKeyMatch('iaai:45862440', rows)?.id).toBe('a')
  })

  it('la regla del itemID no se aplica a una clave de Copart con el mismo número', () => {
    const rows = [
      row('a', '45862440', '2026-10-02T10:00:00Z'),
      row('b', '45000000', '2026-10-01T10:00:00Z'),
    ]
    expect(pickSourceKeyMatch('copart:45862440', rows)?.id).toBe('b')
  })
})

describe('normalizedVinOrNull', () => {
  it('null/undefined/vacío/solo espacios: null', () => {
    expect(normalizedVinOrNull(null)).toBeNull()
    expect(normalizedVinOrNull(undefined)).toBeNull()
    expect(normalizedVinOrNull('')).toBeNull()
    expect(normalizedVinOrNull('   ')).toBeNull()
  })

  it('VIN real: se devuelve recortado', () => {
    expect(normalizedVinOrNull('  1GYS4KEF1ER114026  ')).toBe(
      '1GYS4KEF1ER114026',
    )
  })

  it('dos VIN vacíos nunca "igualan" entre sí: ambos normalizan a null, nunca a un string comparable', () => {
    // Es la garantía central pedida por la consigna: cualquier lógica que
    // compare VIN debe operar sobre normalizedVinOrNull(...), y acá se
    // confirma que la entrada vacía SIEMPRE cae a `null`, nunca a `''`
    // (que sí sería falsamente "igual" a otro `''`).
    const a = normalizedVinOrNull('')
    const b = normalizedVinOrNull('   ')
    expect(a).toBeNull()
    expect(b).toBeNull()
    expect(a === b).toBe(true) // ambos null, pero por eso mismo nunca se debe consultar
  })
})
