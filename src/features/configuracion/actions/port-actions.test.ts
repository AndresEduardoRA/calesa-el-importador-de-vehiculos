import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/lib/auth', () => ({
  requireRole: vi.fn(() => Promise.resolve({ id: 'admin-1' })),
}))

vi.mock('@/features/configuracion/queries/flow-offer-impact', () => ({
  getOfferingFlows: vi.fn(() => Promise.resolve([])),
}))

import { createClient } from '@/lib/supabase/server'
import { getOfferingFlows } from '@/features/configuracion/queries/flow-offer-impact'
import { deletePort } from './port-actions'

/**
 * `deletePort` cuenta, antes de borrar, todo lo que referencia al puerto: las FK
 * son `ON DELETE SET NULL`, así que un borrado directo las deja huérfanas en
 * silencio. B3b suma `part_items` (sus dos FK a `ports`, de origen y de
 * destino) al conteo. Un cliente falso mínimo alcanza: lo que importa es QUÉ
 * tablas y QUÉ filtros pregunta, y qué devuelve con cada número.
 */

interface Call {
  table: string
  or: string | null
  eq: [string, unknown] | null
}

function fakeSupabase(counts: Record<string, number>) {
  const calls: Call[] = []
  const deleted: string[] = []
  const from = vi.fn((table: string) => ({
    select: vi.fn(() => {
      const call: Call = { table, or: null, eq: null }
      calls.push(call)
      const builder = {
        limit: () => builder,
        or(expr: string) {
          call.or = expr
          return builder
        },
        eq(col: string, val: unknown) {
          call.eq = [col, val]
          return builder
        },
        then(resolve: (v: { count: number; error: null }) => unknown) {
          return resolve({ count: counts[table] ?? 0, error: null })
        },
      }
      return builder
    }),
    delete: vi.fn(() => ({
      eq: vi.fn(() => {
        deleted.push(table)
        return Promise.resolve({ error: null })
      }),
    })),
  }))
  return { client: { from }, calls, deleted }
}

describe('deletePort', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('cuenta los repuestos (part_items) por su puerto de origen Y de destino', async () => {
    const fake = fakeSupabase({ part_items: 3 })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    await deletePort('p1')

    const partItems = fake.calls.find((c) => c.table === 'part_items')
    expect(partItems?.or).toBe('origin_port_id.eq.p1,destination_port_id.eq.p1')
    // Las demás referencias siguen contándose como antes.
    expect(fake.calls.map((c) => c.table).sort()).toEqual([
      'part_items',
      'shipments',
      'vehicle_transport',
      'vehicles',
    ])
  })

  it('con repuestos que lo usan pide confirmación y devuelve el conteo, sin borrar', async () => {
    const fake = fakeSupabase({ part_items: 3, vehicle_transport: 1 })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const res = await deletePort('p1')

    expect(res).toEqual({
      needsConfirmation: true,
      operations: 0,
      transport: 1,
      partItems: 3,
      vehicles: 0,
      offeredIn: 0,
    })
    expect(fake.deleted).toEqual([])
  })

  it('un puerto que sólo está en la oferta de algún flujo también pide confirmación, con cuántos', async () => {
    const fake = fakeSupabase({})
    vi.mocked(createClient).mockResolvedValue(fake.client as never)
    vi.mocked(getOfferingFlows).mockResolvedValueOnce(['parts', 'usa'])

    const res = await deletePort('p1')

    expect(res).toMatchObject({ needsConfirmation: true, offeredIn: 2 })
    expect(getOfferingFlows).toHaveBeenCalledWith({ port: 'p1' })
    expect(fake.deleted).toEqual([])
  })

  it('sólo con repuestos (y nada más) igual pide confirmación: antes borraba sin avisar', async () => {
    const fake = fakeSupabase({ part_items: 1 })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const res = await deletePort('p1')

    expect(res).toMatchObject({ needsConfirmation: true, partItems: 1 })
    expect(fake.deleted).toEqual([])
  })

  it('sin ninguna referencia borra; con force no cuenta nada y borra', async () => {
    const clean = fakeSupabase({})
    vi.mocked(createClient).mockResolvedValue(clean.client as never)
    expect(await deletePort('p1')).toEqual({ ok: true })
    expect(clean.deleted).toEqual(['ports'])

    const forced = fakeSupabase({ part_items: 9 })
    vi.mocked(createClient).mockResolvedValue(forced.client as never)
    vi.mocked(getOfferingFlows).mockClear()
    await deletePort('p1', { force: true })
    expect(forced.calls).toEqual([])
    expect(getOfferingFlows).not.toHaveBeenCalled()
    expect(forced.deleted).toEqual(['ports'])
  })
})
