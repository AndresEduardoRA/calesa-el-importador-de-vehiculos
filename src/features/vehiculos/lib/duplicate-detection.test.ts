import { describe, expect, it } from 'vitest'
import {
  findSourceUrlMatch,
  normalizeListingUrl,
  normalizedVinOrNull,
  sameAuctionListing,
} from './duplicate-detection'

describe('normalizeListingUrl / sameAuctionListing', () => {
  it('misma URL exacta: matchea', () => {
    expect(
      sameAuctionListing(
        'https://www.iaai.com/VehicleDetail/45862440',
        'https://www.iaai.com/VehicleDetail/45862440',
      ),
    ).toBe(true)
  })

  it('mismo listado con distintos parámetros de tracking: matchea (ignora query)', () => {
    expect(
      sameAuctionListing(
        'https://www.iaai.com/VehicleDetail/45862440?utm_source=email&session=abc',
        'https://www.iaai.com/VehicleDetail/45862440?ref=whatsapp',
      ),
    ).toBe(true)
  })

  it('pegar la misma URL de IAAI dos veces (con y sin tracking): se detecta', () => {
    // El caso explícito de la consigna: una URL "ya guardada" en
    // vehicles.source_url (tal cual se pegó la primera vez) contra la
    // misma URL pegada de nuevo con otros parámetros.
    const yaGuardada = 'https://www.iaai.com/VehicleDetail/45862440'
    const pegadaDeNuevo =
      'https://www.iaai.com/VehicleDetail/45862440?utm_campaign=fall2026'
    expect(sameAuctionListing(pegadaDeNuevo, yaGuardada)).toBe(true)
  })

  it('distinto host: no matchea', () => {
    expect(
      sameAuctionListing(
        'https://www.copart.com/lot/51015256',
        'https://www.iaai.com/lot/51015256',
      ),
    ).toBe(false)
  })

  it('distinto path (distinto vehículo, mismo host): no matchea', () => {
    expect(
      sameAuctionListing(
        'https://www.iaai.com/VehicleDetail/45862440',
        'https://www.iaai.com/VehicleDetail/99999999',
      ),
    ).toBe(false)
  })

  it('www. vs sin www.: igual', () => {
    expect(
      sameAuctionListing(
        'https://www.copart.com/lot/51015256',
        'https://copart.com/lot/51015256',
      ),
    ).toBe(true)
  })

  it('mayúsculas de host: igual', () => {
    expect(
      sameAuctionListing(
        'https://WWW.Copart.com/lot/51015256',
        'https://copart.com/lot/51015256',
      ),
    ).toBe(true)
  })

  it('barra final: igual', () => {
    expect(
      sameAuctionListing(
        'https://www.copart.com/lot/51015256/',
        'https://www.copart.com/lot/51015256',
      ),
    ).toBe(true)
  })

  it('URL malformada: normalizeListingUrl da null, sameAuctionListing no explota', () => {
    expect(normalizeListingUrl('no es una url')).toBeNull()
    expect(
      sameAuctionListing(
        'no es una url',
        'https://www.copart.com/lot/51015256',
      ),
    ).toBe(false)
    expect(sameAuctionListing('no es una url', 'tampoco esta')).toBe(false)
  })
})

describe('findSourceUrlMatch', () => {
  const pastedUrl = 'https://www.iaai.com/VehicleDetail/45862440?ref=whatsapp'

  it('encuentra el candidato correcto entre varios', () => {
    const candidates = [
      { id: '1', source_url: 'https://www.copart.com/lot/11111111' },
      { id: '2', source_url: 'https://www.iaai.com/VehicleDetail/45862440' },
      { id: '3', source_url: 'https://www.iaai.com/VehicleDetail/99999999' },
    ]
    expect(findSourceUrlMatch(pastedUrl, candidates)).toEqual(candidates[1])
  })

  it('candidato con source_url null: se salta, no rompe ni matchea', () => {
    const candidates = [
      { id: '1', source_url: null },
      { id: '2', source_url: null },
    ]
    expect(findSourceUrlMatch(pastedUrl, candidates)).toBeNull()
  })

  it('lista vacía: null', () => {
    expect(findSourceUrlMatch(pastedUrl, [])).toBeNull()
  })

  it('mezcla de source_url null y uno real: encuentra el real', () => {
    const candidates = [
      { id: '1', source_url: null },
      { id: '2', source_url: 'https://www.iaai.com/VehicleDetail/45862440' },
    ]
    expect(findSourceUrlMatch(pastedUrl, candidates)?.id).toBe('2')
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
