import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import { upsertVehicleTransport } from './vehicle-transport-actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

const VEHICLE = '11111111-1111-4111-8111-111111111111'

/** El `upsert` que la action hace; `error` es lo que devolvería la base. */
function supabaseWith(error: { code?: string; message: string } | null = null) {
  const upsert = vi.fn().mockResolvedValue({ error })
  vi.mocked(mockedCreateClient).mockResolvedValue({
    auth: {
      getClaims: vi
        .fn()
        .mockResolvedValue({ data: { claims: { sub: 'u1' } }, error: null }),
    },
    from: vi.fn(() => ({ upsert })),
  } as unknown as FakeSupabase)
  return upsert
}

function form(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) {
    fd.set(k, v)
  }
  return fd
}

beforeEach(() => {
  vi.mocked(mockedCreateClient).mockReset()
  // 2026-10-08 12:00 en La Paz (16:00 UTC).
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-08T16:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('upsertVehicleTransport — las llegadas reales', () => {
  it('las guarda con sus columnas', async () => {
    const upsert = supabaseWith()
    const res = await upsertVehicleTransport(
      VEHICLE,
      form({
        departed_at: '2026-10-01',
        chile_arrived_at: '2026-10-05',
        workshop_arrived_at: '2026-10-07',
      }),
    )
    expect(res).toEqual({ ok: true })
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        vehicle_id: VEHICLE,
        chile_arrived_at: '2026-10-05',
        workshop_arrived_at: '2026-10-07',
      }),
      { onConflict: 'vehicle_id' },
    )
  })

  it('un campo vacío viaja como null (vaciar una llegada)', async () => {
    const upsert = supabaseWith()
    await upsertVehicleTransport(VEHICLE, form({ chile_arrived_at: '' }))
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        chile_arrived_at: null,
        workshop_arrived_at: null,
      }),
      expect.anything(),
    )
  })

  it('llegada a Chile con la salida vacía: se guarda', async () => {
    const upsert = supabaseWith()
    const res = await upsertVehicleTransport(
      VEHICLE,
      form({ chile_arrived_at: '2026-10-05' }),
    )
    expect(res).toEqual({ ok: true })
    expect(upsert).toHaveBeenCalled()
  })

  it('llegada a Chile anterior a la salida: error con las dos fechas y no llama a la base', async () => {
    const upsert = supabaseWith()
    const res = await upsertVehicleTransport(
      VEHICLE,
      form({ departed_at: '2026-10-05', chile_arrived_at: '2026-10-03' }),
    )
    expect(res).toEqual({
      error:
        'La llegada a Chile (03/10/2026) no puede ser anterior a la salida (05/10/2026). Corregí la que esté mal.',
    })
    expect(upsert).not.toHaveBeenCalled()
  })

  it('llegada al chapista anterior a la de Chile: error y no llama a la base', async () => {
    const upsert = supabaseWith()
    const res = await upsertVehicleTransport(
      VEHICLE,
      form({
        chile_arrived_at: '2026-10-05',
        workshop_arrived_at: '2026-10-04',
      }),
    )
    expect(res.error).toMatch(
      /llegada al chapista .* anterior a la llegada a Chile/,
    )
    expect(upsert).not.toHaveBeenCalled()
  })

  it('el borde de hoy se mide en La Paz: a las 22:00 de La Paz (02:00 UTC de mañana) «hoy» sigue siendo el día de La Paz', async () => {
    vi.setSystemTime(new Date('2026-10-09T02:00:00Z')) // 22:00 del 08/10 en La Paz
    const upsert = supabaseWith()
    const hoy = await upsertVehicleTransport(
      VEHICLE,
      form({ chile_arrived_at: '2026-10-08' }),
    )
    expect(hoy).toEqual({ ok: true })
    const manana = await upsertVehicleTransport(
      VEHICLE,
      form({ chile_arrived_at: '2026-10-09' }),
    )
    expect(manana.error).toContain('no puede ser posterior a hoy (08/10/2026)')
    expect(upsert).toHaveBeenCalledTimes(1)
  })

  it('si la base la rechaza (23514), el mensaje llega tal cual', async () => {
    const message =
      'La llegada a Chile (03/10/2026) no puede ser anterior a la salida (05/10/2026). Corregí la que esté mal. Vehículo: «Honda» (lote 1).'
    supabaseWith({ code: '23514', message })
    const res = await upsertVehicleTransport(
      VEHICLE,
      form({ chile_arrived_at: '2026-10-03' }),
    )
    expect(res).toEqual({ error: message })
  })
})
