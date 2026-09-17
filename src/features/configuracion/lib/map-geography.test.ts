import { describe, expect, it } from 'vitest'
import {
  COUNTRY_GEOGRAPHY,
  countryNameEs,
  fallbackCountryGeography,
  resolveCountryGeography,
} from '@/features/configuracion/lib/map-geography'

describe('resolveCountryGeography', () => {
  it('resuelve los dos países curados', () => {
    expect(resolveCountryGeography('Chile')?.cc).toBe('CL')
    expect(resolveCountryGeography('Estados Unidos')?.cc).toBe('US')
  })

  it('resuelve por coincidencia laxa — sin acentos, sin puntos, minúsculas', () => {
    expect(resolveCountryGeography('chile')?.cc).toBe('CL')
    expect(resolveCountryGeography('CHILE')?.cc).toBe('CL')
    expect(resolveCountryGeography('EE. UU.')?.cc).toBe('US')
    expect(resolveCountryGeography('EE UU')?.cc).toBe('US')
    expect(resolveCountryGeography('EEUU')?.cc).toBe('US')
    expect(resolveCountryGeography('USA')?.cc).toBe('US')
    expect(resolveCountryGeography('  estados   unidos  ')?.cc).toBe('US')
  })

  it('resuelve genéricamente cualquier país de world.topo.json, sin entrada curada', () => {
    // Ya no es una lista cerrada de dos: China entró a `world.topo.json`
    // (§ objetivo de este prompt) y resuelve igual que Chile/EE. UU., sólo
    // que sin bbox/adm1/ciudades curados a mano.
    expect(resolveCountryGeography('China')).toEqual({
      cc: 'CN',
      label: 'China',
      cities: [],
    })
    expect(resolveCountryGeography('Bolivia')).toEqual({
      cc: 'BO',
      label: 'Bolivia',
      cities: [],
    })
    // Coincidencia laxa también en el camino genérico.
    expect(resolveCountryGeography('  china  ')?.cc).toBe('CN')
  })

  it('no resuelve un país fuera de world.topo.json ni texto vacío/irreconocible', () => {
    expect(resolveCountryGeography('Francia')).toBeNull()
    expect(resolveCountryGeography('Wakanda')).toBeNull()
    expect(resolveCountryGeography('')).toBeNull()
  })

  it('no resuelve null', () => {
    expect(resolveCountryGeography(null)).toBeNull()
  })

  it('cada país curado trae ciudades de referencia', () => {
    for (const country of COUNTRY_GEOGRAPHY) {
      expect(country.cities.length).toBeGreaterThan(0)
    }
  })
})

describe('countryNameEs', () => {
  it('nombre canónico en español para un cc real', () => {
    expect(countryNameEs('CL')).toBe('Chile')
    expect(countryNameEs('US')).toBe('Estados Unidos')
    expect(countryNameEs('CN')).toBe('China')
  })

  it('null para un código que ICU no reconoce como país', () => {
    expect(countryNameEs('XX')).toBeNull()
    expect(countryNameEs('')).toBeNull()
  })
})

describe('fallbackCountryGeography', () => {
  it('nunca es null — hay al menos un país en la lista cerrada', () => {
    expect(fallbackCountryGeography()).not.toBeNull()
  })

  it('devuelve el primero en orden alfabético, mismo criterio que defaultActiveCountry', () => {
    expect(fallbackCountryGeography().label).toBe('Chile')
  })

  it('resuelve por resolveCountryGeography contra su propio label', () => {
    const fallback = fallbackCountryGeography()
    expect(resolveCountryGeography(fallback.label)?.cc).toBe(fallback.cc)
  })
})
