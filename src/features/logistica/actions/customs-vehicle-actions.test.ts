import { beforeEach, describe, expect, it, vi } from 'vitest'

const revalidatePath = vi.fn()
vi.mock('next/cache', () => ({
  revalidatePath: (...a: unknown[]) => revalidatePath(...a),
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import {
  addVehicleToCustomsDeclaration,
  createCustomsDeclarationWithVehicle,
  removeVehicleFromCustomsDeclaration,
  updateCustomsDeclaration,
} from './customs-actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

/**
 * La declaración de un vehículo se gestiona desde `/logistica/vehiculo/[id]`: las actions que la
 * tocan tienen que refrescar esa ficha (y la USA, que la referencia), no sólo
 * `/logistica/declaraciones`. Y «crear con este vehículo» es UNA llamada a la RPC (todo o nada), no
 * un insert más un vínculo.
 */

const USER = { data: { claims: { sub: 'user-1' } }, error: null }

function fd(fields: Record<string, string>): FormData {
  const out = new FormData()
  for (const [k, v] of Object.entries(fields)) {
    out.set(k, v)
  }
  return out
}

function revalidated(): string[] {
  return revalidatePath.mock.calls.map((c) => String(c[0]))
}

beforeEach(() => {
  revalidatePath.mockClear()
})

describe('createCustomsDeclarationWithVehicle', () => {
  function client(rpc: ReturnType<typeof vi.fn>) {
    const supabase = {
      auth: { getClaims: vi.fn().mockResolvedValue(USER) },
      rpc,
      from: vi.fn(() => {
        throw new Error('No debe tocar tablas: todo va por la RPC')
      }),
    } as unknown as FakeSupabase
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
  }

  it('hace UNA llamada a la RPC con el vehículo y sólo los campos cargados', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 'new-id', error: null })
    client(rpc)
    const res = await createCustomsDeclarationWithVehicle(
      'veh-1',
      fd({ dui_number: ' DUI-9 ', aforo_channel: '', notes: 'algo' }),
    )
    expect(res).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith(
      'create_customs_declaration_with_vehicle',
      {
        p_vehicle_id: 'veh-1',
        p_dui_number: 'DUI-9',
        p_notes: 'algo',
      },
    )
  })

  it('refresca la ficha del vehículo, la USA y la lista de declaraciones', async () => {
    client(vi.fn().mockResolvedValue({ data: 'new-id', error: null }))
    await createCustomsDeclarationWithVehicle('veh-1', fd({}))
    expect(revalidated()).toEqual(
      expect.arrayContaining([
        '/logistica/declaraciones',
        '/logistica/vehiculo/veh-1',
        '/vehiculos/usa/veh-1',
      ]),
    )
  })

  it.each([
    ['23505', 'Ya existe una declaración con ese número de DUI.'],
    ['23505', 'Ese vehículo ya está en otra declaración activa.'],
    [
      '23514',
      'El vehículo «Honda» (lote 1) está en «En subasta», una fase donde no se arma la declaración de aduana: no se puede meterlo en una declaración. Lo que ya tiene se conserva. No se guardó el cambio.',
    ],
  ])(
    'un rechazo %s llega con el mensaje de la base, entero, y no refresca nada',
    async (code, message) => {
      client(
        vi.fn().mockResolvedValue({ data: null, error: { code, message } }),
      )
      const res = await createCustomsDeclarationWithVehicle('veh-1', fd({}))
      expect(res).toEqual({ error: message })
      expect(revalidatePath).not.toHaveBeenCalled()
    },
  )

  it('un canal de aforo inválido ni llega a la RPC', async () => {
    const rpc = vi.fn()
    client(rpc)
    const res = await createCustomsDeclarationWithVehicle(
      'veh-1',
      fd({ aforo_channel: 'azul' }),
    )
    expect(res).toEqual({ error: 'Canal de aforo inválido.' })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('updateCustomsDeclaration', () => {
  function client(result: { data: unknown; error: unknown }) {
    const select = vi.fn().mockResolvedValue(result)
    const supabase = {
      auth: { getClaims: vi.fn().mockResolvedValue(USER) },
      from: vi.fn(() => ({
        update: vi.fn(() => ({ eq: vi.fn(() => ({ select })) })),
      })),
    } as unknown as FakeSupabase
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
  }

  it('refresca las fichas de TODOS los vehículos: los datos son de la DUI', async () => {
    client({ data: [{ id: 'd1' }], error: null })
    expect(await updateCustomsDeclaration('d1', fd({}))).toEqual({ ok: true })
    expect(revalidated()).toEqual(
      expect.arrayContaining([
        '/logistica/declaraciones/d1',
        '/logistica/vehiculo/[id]',
        '/vehiculos/usa/[id]',
      ]),
    )
  })

  it('si la base no tocó ninguna fila (la DUI incluye vehículos que no ve) no dice «ok»', async () => {
    client({ data: [], error: null })
    const res = await updateCustomsDeclaration('d1', fd({}))
    expect(res).toEqual({ error: expect.stringContaining('No se guardó') })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('un número de DUI duplicado dice que ya existe', async () => {
    client({ data: null, error: { code: '23505', message: 'duplicate key' } })
    expect(await updateCustomsDeclaration('d1', fd({}))).toEqual({
      error: 'Ya existe una declaración con ese número de DUI.',
    })
  })
})

describe('addVehicleToCustomsDeclaration', () => {
  function client(insertError: unknown) {
    const supabase = {
      auth: { getClaims: vi.fn().mockResolvedValue(USER) },
      from: vi.fn((table: string) => {
        if (table === 'customs_declarations') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({ data: { aforo_channel: null } }),
              }),
            }),
          }
        }
        return { insert: () => Promise.resolve({ error: insertError }) }
      }),
    } as unknown as FakeSupabase
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
  }

  it('refresca la ficha del vehículo que se sumó', async () => {
    client(null)
    expect(await addVehicleToCustomsDeclaration('d1', 'veh-1')).toEqual({
      ok: true,
    })
    expect(revalidated()).toEqual(
      expect.arrayContaining([
        '/logistica/declaraciones/d1',
        '/logistica/vehiculo/veh-1',
        '/vehiculos/usa/veh-1',
      ]),
    )
  })

  it('un 23505 (ya está en otra DUI activa) lo dice', async () => {
    client({ code: '23505', message: 'duplicate key' })
    expect(await addVehicleToCustomsDeclaration('d1', 'veh-1')).toEqual({
      error: 'Ese vehículo ya está en otra declaración activa.',
    })
  })

  it('un 23514 (la ventana de la fase) llega con el mensaje de la base', async () => {
    const message =
      'El vehículo «Honda» (lote 1) está en «En subasta», una fase donde no se arma la declaración de aduana. No se guardó el cambio.'
    client({ code: '23514', message })
    expect(await addVehicleToCustomsDeclaration('d1', 'veh-1')).toEqual({
      error: message,
    })
  })
})

describe('removeVehicleFromCustomsDeclaration', () => {
  function client(opts: {
    aforo?: string | null
    updateError?: { code: string; message: string } | null
  }) {
    const supabase = {
      auth: { getClaims: vi.fn().mockResolvedValue(USER) },
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: {
                  declaration_id: 'd1',
                  vehicle_id: 'veh-1',
                  declaration: { aforo_channel: opts.aforo ?? null },
                },
              }),
          }),
        }),
        update: () => ({
          eq: () => Promise.resolve({ error: opts.updateError ?? null }),
        }),
      })),
    } as unknown as FakeSupabase
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
  }

  it('refresca la ficha del vehículo que se sacó', async () => {
    client({})
    expect(await removeVehicleFromCustomsDeclaration('link1')).toEqual({
      ok: true,
    })
    expect(revalidated()).toEqual(
      expect.arrayContaining([
        '/logistica/declaraciones',
        '/logistica/vehiculo/veh-1',
        '/vehiculos/usa/veh-1',
      ]),
    )
  })

  it('con canal de aforo no saca y no refresca', async () => {
    client({ aforo: 'green' })
    const res = await removeVehicleFromCustomsDeclaration('link1')
    expect(res).toEqual({ error: expect.stringContaining('canal de aforo') })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('un 23514 (lo dejaría sin «Tiene DUI» en una fase que lo exige) llega legible', async () => {
    const message =
      'El vehículo «Honda» (lote 1) está en «Nacionalización», que pide «Tiene DUI»: este cambio se lo quitaría, y no se puede mientras siga en esa fase. No se guardó el cambio.'
    client({ updateError: { code: '23514', message } })
    expect(await removeVehicleFromCustomsDeclaration('link1')).toEqual({
      error: message,
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
