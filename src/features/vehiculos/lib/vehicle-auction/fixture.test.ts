import { describe, expect, it } from 'vitest'
import { apibaraFixtureEnabled, fixtureFetch } from './fixture'

describe('apibaraFixtureEnabled', () => {
  it('sólo con APIBARA_FIXTURE y E2E_PROD a la vez', () => {
    expect(apibaraFixtureEnabled({})).toBe(false)
    expect(apibaraFixtureEnabled({ APIBARA_FIXTURE: '1' })).toBe(false)
    expect(apibaraFixtureEnabled({ E2E_PROD: '1' })).toBe(false)
    expect(apibaraFixtureEnabled({ APIBARA_FIXTURE: '1', E2E_PROD: '0' })).toBe(
      false,
    )
    expect(apibaraFixtureEnabled({ APIBARA_FIXTURE: '1', E2E_PROD: '1' })).toBe(
      true,
    )
  })
})

describe('fixtureFetch', () => {
  it('resuelve por la clave de origen de la URL', () => {
    const r = fixtureFetch({
      lot: '51015256',
      original: 'https://www.copart.com/lot/51015256',
    })
    expect(r.kind === 'ok' && r.vehicle.lot_number).toBe('51015256')
  })

  it('en IAAI la URL trae el itemID, no el lote', () => {
    const r = fixtureFetch({
      lot: '45862440',
      original: 'https://www.iaai.com/VehicleDetail/45862440~US',
    })
    expect(r.kind === 'ok' && r.vehicle.lot_number).toBe('45364479')
  })

  it('sin URL resuelve por lote suelto', () => {
    const r = fixtureFetch({ lot: '98436375' })
    expect(r.kind === 'ok' && r.vehicle.platform).toBe('copart')
  })

  it('un listado desconocido es not_found', () => {
    expect(
      fixtureFetch({
        lot: '1',
        original: 'https://www.copart.com/lot/12345678',
      }),
    ).toEqual({ kind: 'not_found' })
  })
})
