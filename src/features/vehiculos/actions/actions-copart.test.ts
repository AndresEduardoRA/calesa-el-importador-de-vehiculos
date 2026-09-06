import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { ApibaraVehicle } from '@/features/vehiculos/lib/vehicle-auction/types'

// Mockea el transporte, no la lógica: `scrapeVehicle` es la orquestación real
// que queremos probar (año viejo ya no corta antes de calcular `yearWarning`/
// `imagesOk`/duplicados).
vi.mock('@/features/vehiculos/lib/vehicle-auction/fetch', () => ({
  fetchApibaraVehicle: vi.fn(),
}))

import { fetchApibaraVehicle } from '@/features/vehiculos/lib/vehicle-auction/fetch'
import { scrapeVehicle } from './actions-copart'

// Sin `vin` a propósito: `normalizedVinOrNull` lo deja en `null` y
// `lookupVehicleByVin` nunca se llama, así que el test no toca Supabase real.
const OLD_YEAR_VEHICLE: ApibaraVehicle = {
  platform: 'copart',
  lot_number: '51015256',
  title: '2019 HONDA CIVIC',
  year: 2019,
}

describe('scrapeVehicle — año viejo ya no bloquea', () => {
  beforeEach(() => {
    process.env.APIBARA_API_KEY = 'test-key'
    vi.mocked(fetchApibaraVehicle).mockResolvedValue({
      kind: 'ok',
      vehicle: OLD_YEAR_VEHICLE,
    })
  })

  it('vehículo de un año anterior a MIN_VEHICLE_YEAR: llega con data + yearWarning, sin error', async () => {
    const result = await scrapeVehicle({ lot: '51015256' })
    expect(result.error).toBeUndefined()
    expect(result.data).toBeDefined()
    expect(result.data?.year).toBe(2019)
    expect(result.yearWarning).toBe(true)
  })
})
