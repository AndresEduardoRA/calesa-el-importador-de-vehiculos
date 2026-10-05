import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import {
  resolveLegacyShipmentParam,
  resolveLogisticsFilters,
} from './shipment-groups'

/**
 * `?embarque=` ya no lleva el id de un embarque sino su REFERENCIA. Una URL
 * vieja con el uuid se traduce a la referencia de `shipments` (que sólo se lee
 * para esto) o se ignora si no se puede; lo que ya es una referencia no toca la
 * base. `resolveLogisticsFilters` es el único punto por el que pasan las
 * pantallas.
 */

const LEGACY_ID = '3f2b8c1e-9a4d-4e6f-8b1a-2c7d5e9f0a11'

/** El `from('shipments').select().eq().maybeSingle()` de la tabla congelada. */
function fakeShipments(reference: string | null | 'missing') {
  const maybeSingle = vi.fn(() =>
    Promise.resolve({
      data: reference === 'missing' ? null : { reference },
      error: null,
    }),
  )
  const eq = vi.fn(() => ({ maybeSingle }))
  const select = vi.fn(() => ({ eq }))
  const from = vi.fn(() => ({ select }))
  return { client: { from }, from, select, eq }
}

describe('resolveLegacyShipmentParam', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset()
  })

  it('una referencia pasa tal cual y NO consulta la base', async () => {
    await expect(resolveLegacyShipmentParam('MSCU-2026-0468')).resolves.toBe(
      'MSCU-2026-0468',
    )
    await expect(resolveLegacyShipmentParam('none')).resolves.toBe('none')
    expect(createClient).not.toHaveBeenCalled()
  })

  it('sin valor devuelve null y NO consulta la base', async () => {
    await expect(resolveLegacyShipmentParam(null)).resolves.toBeNull()
    expect(createClient).not.toHaveBeenCalled()
  })

  it('un id viejo se traduce a la referencia de ese embarque, por su id', async () => {
    const fake = fakeShipments('MSCU-2026-0468')
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    await expect(resolveLegacyShipmentParam(LEGACY_ID)).resolves.toBe(
      'MSCU-2026-0468',
    )
    expect(fake.from).toHaveBeenCalledWith('shipments')
    expect(fake.select).toHaveBeenCalledWith('reference')
    expect(fake.eq).toHaveBeenCalledWith('id', LEGACY_ID)
  })

  it('un id viejo que no existe, o sin referencia, se ignora', async () => {
    const other = '9c1d4e7a-0b2f-4a3c-9d8e-1f2a3b4c5d6e'
    vi.mocked(createClient).mockResolvedValue(
      fakeShipments('missing').client as never,
    )
    await expect(resolveLegacyShipmentParam(other)).resolves.toBeNull()

    const blank = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
    vi.mocked(createClient).mockResolvedValue(
      fakeShipments('   ').client as never,
    )
    await expect(resolveLegacyShipmentParam(blank)).resolves.toBeNull()
  })
})

describe('resolveLogisticsFilters', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset()
  })

  it('con una referencia es parseLogisticsFilters y nada más', async () => {
    const filters = await resolveLogisticsFilters({
      embarque: 'MSCU-1',
      dias: '7',
    })
    expect(filters.shipmentRef).toBe('MSCU-1')
    expect(filters.minDays).toBe(7)
    expect(createClient).not.toHaveBeenCalled()
  })

  it('traduce el id viejo y deja el resto de los filtros como venían', async () => {
    vi.mocked(createClient).mockResolvedValue(
      fakeShipments('MSCU-2026-0999').client as never,
    )
    const filters = await resolveLogisticsFilters({
      embarque: '5d6e7f80-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
      aforo: 'red',
    })
    expect(filters.shipmentRef).toBe('MSCU-2026-0999')
    expect(filters.aforo).toEqual(['red'])
  })

  it('un id viejo imposible de traducir deja el filtro apagado', async () => {
    vi.mocked(createClient).mockResolvedValue(
      fakeShipments('missing').client as never,
    )
    const filters = await resolveLogisticsFilters({
      embarque: '0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d',
    })
    expect(filters.shipmentRef).toBeNull()
  })
})
