import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/configuracion/queries/flow-offer-impact', () => ({
  getOfferingFlows: vi.fn(() => Promise.resolve([])),
}))

import { createClient } from '@/lib/supabase/server'
import { getOfferingFlows } from '@/features/configuracion/queries/flow-offer-impact'
import { getContactCompanyUsage } from './empresas'

/**
 * `getContactCompanyUsage` es la única implementación del conteo de usos de una
 * empresa (el tab «Dónde aparece» y el mensaje de confirmar el borrado). B3b
 * suma `part_items`: las CINCO FK de un repuesto hacia una empresa (proveedor,
 * bodega EEUU, transportista, naviera, taller) son `ON DELETE SET NULL`, así que
 * borrar una empresa deja repuestos sin su proveedor en silencio. Un cliente
 * falso mínimo alcanza: lo que importa es qué filtro arma y cómo suma.
 */

function fakeSupabase(
  counts: Record<string, number>,
  rpc: Record<string, number> = {},
) {
  const or: Record<string, string> = {}
  const rpcCalls: { fn: string; args: unknown }[] = []
  const from = vi.fn((table: string) => ({
    select: vi.fn(() => {
      const builder = {
        limit: () => builder,
        eq: () => builder,
        is: () => builder,
        or(expr: string) {
          or[table] = expr
          return builder
        },
        then(resolve: (v: { count: number; error: null }) => unknown) {
          return resolve({ count: counts[table] ?? 0, error: null })
        },
      }
      return builder
    }),
  }))
  const rpcFn = vi.fn((fn: string, args: unknown) => {
    rpcCalls.push({ fn, args })
    return Promise.resolve({ data: rpc[fn] ?? 0, error: null })
  })
  return { client: { from, rpc: rpcFn }, or, rpcCalls }
}

describe('getContactCompanyUsage', () => {
  it('cuenta los repuestos que la nombran en CUALQUIERA de sus cinco columnas de empresa', async () => {
    const fake = fakeSupabase({ part_items: 4 })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const usage = await getContactCompanyUsage('c1')

    expect(usage.partItems).toBe(4)
    expect(fake.or['part_items']?.split(',').sort()).toEqual([
      'carrier_company_id.eq.c1',
      'courier_company_id.eq.c1',
      'supplier_company_id.eq.c1',
      'us_warehouse_company_id.eq.c1',
      'workshop_company_id.eq.c1',
    ])
  })

  it('cuenta las compras de repuestos que la tienen de proveedor por la RPC (sólo una cuenta, B8)', async () => {
    const fake = fakeSupabase({}, { part_company_purchase_count: 3 })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const usage = await getContactCompanyUsage('c1')

    expect(usage.partPurchases).toBe(3)
    expect(fake.rpcCalls).toEqual([
      { fn: 'part_company_purchase_count', args: { p_company_id: 'c1' } },
    ])
  })

  it('cuenta las cotizaciones de repuestos que la tienen de bodega de origen', async () => {
    const fake = fakeSupabase({ part_quotes: 2 })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    expect((await getContactCompanyUsage('c1')).partQuotes).toBe(2)
  })

  it('cuenta en cuántos flujos se ofrece como naviera (la oferta de transporte), por su id', async () => {
    vi.mocked(getOfferingFlows).mockResolvedValueOnce(['parts', 'usa'])
    const fake = fakeSupabase({})
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const usage = await getContactCompanyUsage('c1')

    expect(usage.flowOffers).toBe(2)
    expect(getOfferingFlows).toHaveBeenCalledWith({ company: 'c1' })
  })

  it('devuelve los siete conteos, con 0 donde no hay nada', async () => {
    const fake = fakeSupabase({
      vehicle_expenses: 2,
      vehicle_transport: 1,
      contact_people: 5,
    })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    expect(await getContactCompanyUsage('c1')).toEqual({
      vehicleExpenses: 2,
      vehicleTransport: 1,
      partItems: 0,
      partPurchases: 0,
      partQuotes: 0,
      flowOffers: 0,
      contactPeople: 5,
    })
  })
})
