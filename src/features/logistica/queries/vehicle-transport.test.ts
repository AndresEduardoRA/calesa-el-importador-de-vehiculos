import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/configuracion/queries/flow-transport', () => ({
  getFlowTransportOptions: vi.fn(() => Promise.resolve(null)),
}))

import { createClient } from '@/lib/supabase/server'
import {
  getVehiclePhaseGuards,
  getVehicleTransportCard,
} from './vehicle-transport'

/**
 * H9: la pantalla anticipa el rechazo de la base leyendo la CONFIGURACIÓN —la fila de la fase actual
 * del vehículo, `vehicle_states.allows_container_assignment`—, no una copia de la regla. Y la lee en
 * la MISMA consulta que el nombre de la fase (la que ya hacía H2): ninguna lectura de más. Un
 * cliente falso mínimo alcanza: lo que importa es qué tabla y qué columnas pide, y qué arma.
 */

interface Db {
  vehicles?: { current_state_id: string | null } | null
  vehicle_states?: { name: string; allows_container_assignment: boolean } | null
  vehicle_state_requirements?: { field_key: string | null }[]
}

function fakeSupabase(db: Db) {
  const selects: { table: string; columns: string }[] = []
  const from = vi.fn((table: string) => ({
    select: vi.fn((columns: string) => {
      selects.push({ table, columns })
      const result = () => {
        switch (table) {
          case 'vehicles':
            return { data: db.vehicles ?? null }
          case 'vehicle_states':
            return { data: db.vehicle_states ?? null }
          case 'vehicle_state_requirements':
            return { data: db.vehicle_state_requirements ?? [] }
          default:
            return { data: table === 'ports' ? [] : null }
        }
      }
      const builder = {
        eq: () => builder,
        order: () => Promise.resolve(result()),
        maybeSingle: () => Promise.resolve(result()),
        then: (resolve: (v: unknown) => unknown) => resolve(result()),
      }
      return builder
    }),
  }))
  const rpc = vi.fn(() => Promise.resolve({ data: [], error: null }))
  return { client: { from, rpc }, selects }
}

const CLOSED = { name: 'En subasta', allows_container_assignment: false }
const OPEN = { name: 'Embarcado (naviera)', allows_container_assignment: true }

describe('getVehiclePhaseGuards', () => {
  beforeEach(() => vi.mocked(createClient).mockReset())

  it('con la marca apagada devuelve la ventana cerrada con el nombre de la fase', async () => {
    const fake = fakeSupabase({
      vehicles: { current_state_id: 's1' },
      vehicle_states: CLOSED,
    })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const guards = await getVehiclePhaseGuards('v1')

    expect(guards.containerWindow).toEqual({
      phaseName: 'En subasta',
      allowed: false,
    })
    expect(guards.phaseLock).toBeNull()
  })

  it('con la marca encendida devuelve la ventana abierta (el aviso es de quien la consume)', async () => {
    const fake = fakeSupabase({
      vehicles: { current_state_id: 's1' },
      vehicle_states: OPEN,
    })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    expect((await getVehiclePhaseGuards('v1')).containerWindow).toEqual({
      phaseName: 'Embarcado (naviera)',
      allowed: true,
    })
  })

  it('pide la marca en la MISMA lectura de la fase que el nombre: una sola consulta a vehicle_states', async () => {
    const fake = fakeSupabase({
      vehicles: { current_state_id: 's1' },
      vehicle_states: CLOSED,
    })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    await getVehiclePhaseGuards('v1')

    const states = fake.selects.filter((s) => s.table === 'vehicle_states')
    expect(states).toHaveLength(1)
    expect(states[0]?.columns).toContain('allows_container_assignment')
    expect(states[0]?.columns).toContain('name')
  })

  it('sigue armando el aviso de H2 con los requisitos bloqueantes de dato de la fase', async () => {
    const fake = fakeSupabase({
      vehicles: { current_state_id: 's1' },
      vehicle_states: OPEN,
      vehicle_state_requirements: [
        { field_key: 'transport.carrier' },
        { field_key: null },
        { field_key: 'transport.container_number' },
      ],
    })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const guards = await getVehiclePhaseGuards('v1')

    expect(guards.phaseLock).toEqual({
      phaseName: 'Embarcado (naviera)',
      fieldKeys: ['transport.carrier', 'transport.container_number'],
    })
  })

  it('un vehículo sin fase no tiene marca que leer: los dos avisos son null y no se pregunta por la fase', async () => {
    const fake = fakeSupabase({ vehicles: { current_state_id: null } })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    expect(await getVehiclePhaseGuards('v1')).toEqual({
      phaseLock: null,
      containerWindow: null,
    })
    expect(fake.selects.map((s) => s.table)).toEqual(['vehicles'])
  })

  it('un vehículo que la RLS no deja ver (papelera, sin acceso) tampoco avisa nada', async () => {
    const fake = fakeSupabase({ vehicles: null })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    expect(await getVehiclePhaseGuards('v1')).toEqual({
      phaseLock: null,
      containerWindow: null,
    })
  })
})

describe('getVehicleTransportCard — los avisos de la fase sólo para quien edita', () => {
  beforeEach(() => vi.mocked(createClient).mockReset())

  it('con permiso de escritura trae la ventana de contenedor de la fase actual', async () => {
    const fake = fakeSupabase({
      vehicles: { current_state_id: 's1' },
      vehicle_states: CLOSED,
    })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const card = await getVehicleTransportCard('v1', true)

    expect(card.containerWindow).toEqual({
      phaseName: 'En subasta',
      allowed: false,
    })
  })

  it('sin permiso de escritura no lee la fase ni arma el aviso', async () => {
    const fake = fakeSupabase({
      vehicles: { current_state_id: 's1' },
      vehicle_states: CLOSED,
    })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const card = await getVehicleTransportCard('v1', false)

    expect(card.containerWindow).toBeNull()
    expect(card.phaseLock).toBeNull()
    expect(fake.selects.map((s) => s.table)).not.toContain('vehicle_states')
  })
})
