import { describe, expect, it } from 'vitest'
import {
  COUNTRY_GEOGRAPHY,
  fallbackCountryGeography,
  resolveCountryGeography,
} from '@/features/configuracion/lib/map-geography'

describe('resolveCountryGeography', () => {
  it('resuelve los dos valores que hoy tiene ports.country en la base', () => {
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

  it('no resuelve un país sin geometría — el llamador degrada, no explota', () => {
    expect(resolveCountryGeography('China')).toBeNull()
    expect(resolveCountryGeography('Bolivia')).toBeNull()
    expect(resolveCountryGeography('')).toBeNull()
  })

  it('no resuelve null', () => {
    expect(resolveCountryGeography(null)).toBeNull()
  })

  it('cada país de la lista cerrada trae ciudades de referencia', () => {
    for (const country of COUNTRY_GEOGRAPHY) {
      expect(country.cities.length).toBeGreaterThan(0)
    }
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
