import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import { getVehicleOutOfRule } from './vehicle-out-of-rule'

/**
 * El lector del aviso «Fuera de regla» de la ficha USA: lo que falta sale de `vehicle_out_of_rule` tal
 * cual, y lo que venció (`vehicle_out_of_rule_expired_docs`, 20261008170000) sólo cambia el detalle de
 * las etiquetas que la base ya nombró. Un error de cualquiera de las dos lanza.
 */

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

function fake({
  outOfRule,
  expired = { data: [], error: null, status: 200 },
}: {
  outOfRule: { data: unknown; error: unknown; status: number }
  expired?: { data: unknown; error: unknown; status: number }
}) {
  const rpc = vi.fn((name: string) =>
    Promise.resolve(name === 'vehicle_out_of_rule' ? outOfRule : expired),
  )
  const from = vi.fn(() => ({
    select: () => ({
      eq: () => ({
        maybeSingle: () =>
          Promise.resolve({ data: { name: 'Embarcado' }, error: null }),
      }),
    }),
  }))
  vi.mocked(mockedCreateClient).mockResolvedValue({
    rpc,
    from,
  } as unknown as FakeSupabase)
  return rpc
}

const row = (over: Record<string, unknown> = {}) => ({
  state_id: 's1',
  vehicle_id: 'v1',
  vehicle_name: 'X',
  lot: '1',
  missing_fields: [],
  missing_docs: ['DUI', 'Póliza (1 de 2)', 'SAT'],
  total: 1,
  ...over,
})

beforeEach(() => {
  vi.mocked(mockedCreateClient).mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('getVehicleOutOfRule', () => {
  it('en regla: null, y no pregunta por vencidos', async () => {
    const rpc = fake({ outOfRule: { data: [], error: null, status: 200 } })
    expect(await getVehicleOutOfRule('v1')).toBeNull()
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('sin documentos que falten: no pregunta por vencidos', async () => {
    const rpc = fake({
      outOfRule: {
        data: [row({ missing_fields: ['Naviera'], missing_docs: [] })],
        error: null,
        status: 200,
      },
    })
    expect(await getVehicleOutOfRule('v1')).toEqual({
      phaseName: 'Embarcado',
      fields: ['Naviera'],
      docs: [],
      docDetails: {},
    })
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('las etiquetas no cambian; las que vencieron llevan su detalle (dd/mm) y las demás no', async () => {
    const rpc = fake({
      outOfRule: { data: [row()], error: null, status: 200 },
      expired: {
        data: [
          { missing_doc: 'DUI', doc_name: 'DUI', expired_on: '2026-11-12' },
          {
            missing_doc: 'Póliza (1 de 2)',
            doc_name: 'Póliza',
            expired_on: '2026-10-01',
          },
        ],
        error: null,
        status: 200,
      },
    })
    expect(await getVehicleOutOfRule('v1')).toEqual({
      phaseName: 'Embarcado',
      fields: [],
      docs: ['DUI', 'Póliza (1 de 2)', 'SAT'],
      docDetails: {
        DUI: 'venció el 12/11, subí uno nuevo y aprobalo en Documentos',
        'Póliza (1 de 2)':
          'venció el 01/10, subí uno nuevo y aprobalo en Documentos',
      },
    })
    expect(rpc).toHaveBeenCalledWith('vehicle_out_of_rule_expired_docs', {
      p_vehicle_id: 'v1',
    })
  })

  it('un vencido cuya etiqueta la base no nombró (las dos lecturas no son atómicas) no se inventa', async () => {
    fake({
      outOfRule: {
        data: [row({ missing_docs: ['SAT'] })],
        error: null,
        status: 200,
      },
      expired: {
        data: [
          { missing_doc: 'DUI', doc_name: 'DUI', expired_on: '2026-11-12' },
        ],
        error: null,
        status: 200,
      },
    })
    expect((await getVehicleOutOfRule('v1'))?.docDetails).toEqual({})
  })

  it('un error de la lectura de vencidos lanza: no cae a «falta»', async () => {
    fake({
      outOfRule: { data: [row()], error: null, status: 200 },
      expired: {
        data: null,
        error: { message: 'boom', code: 'XX000' },
        status: 400,
      },
    })
    await expect(getVehicleOutOfRule('v1')).rejects.toThrow()
  })
})
