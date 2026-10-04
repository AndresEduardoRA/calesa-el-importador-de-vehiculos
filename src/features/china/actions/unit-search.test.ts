import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('../queries/china-units', () => ({ readOrdinals: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { readOrdinals } from '../queries/china-units'
import { searchChinaUnits } from './unit-search'

/**
 * C6 (docs/flujos-por-origen.md §3.1): el selector de unidades del alta de un proyecto de repuestos.
 * Busca por modelo, VIN o cliente, de a veinte, por la RLS de quien busca, y rotula cada unidad con
 * su lugar en la venta.
 */

interface Row {
  id: string
  model_label: string
  vin: string | null
  client_name: string
  quote_id: string | null
  current_state: { name: string; color: string } | null
  part_projects: { id: string }[] | null
}

function db(rows: Row[], error: { message: string } | null = null) {
  const calls: { or?: string; range?: [number, number] } = {}
  const builder = {
    select: () => builder,
    order: () => builder,
    range: (a: number, b: number) => {
      calls.range = [a, b]
      return builder
    },
    or: (filter: string) => {
      calls.or = filter
      return builder
    },
    returns: () => Promise.resolve({ data: rows, error }),
  }
  vi.mocked(createClient).mockResolvedValue({
    from: () => builder,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return calls
}

const row = (n: number, over: Partial<Row> = {}): Row => ({
  id: `u${n}`,
  model_label: `Modelo ${n}`,
  vin: null,
  client_name: `Cliente ${n}`,
  quote_id: 'q1',
  current_state: { name: 'En tránsito', color: '#112233' },
  part_projects: [],
  ...over,
})

describe('searchChinaUnits', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(readOrdinals).mockResolvedValue(new Map())
  })

  it('rotula cada unidad con su lugar en la venta cuando la venta cubre varias', async () => {
    db([row(1), row(2)])
    vi.mocked(readOrdinals).mockResolvedValue(
      new Map([
        ['u1', { position: 1, total: 2 }],
        ['u2', { position: 2, total: 2 }],
      ]),
    )
    const page = await searchChinaUnits('')
    expect(page.items.map((i) => i.label)).toEqual([
      'Modelo 1 · Unidad 1 de 2',
      'Modelo 2 · Unidad 2 de 2',
    ])
    expect(page.hasMore).toBe(false)
  })

  it('trae el cliente, el VIN, la fase y si ya tiene proyecto (se ofrece igual, para que se vea por qué no se elige)', async () => {
    db([
      row(1, { vin: 'VIN1', part_projects: [{ id: 'p1' }] }),
      row(2, { current_state: null, part_projects: null }),
    ])
    const page = await searchChinaUnits('')
    expect(page.items[0]).toMatchObject({
      id: 'u1',
      vin: 'VIN1',
      clientName: 'Cliente 1',
      stateName: 'En tránsito',
      stateColor: '#112233',
      hasProject: true,
    })
    expect(page.items[1]).toMatchObject({
      stateName: null,
      stateColor: null,
      hasProject: false,
    })
  })

  it('busca por modelo, VIN o cliente con el término escapado, y pagina de a veinte', async () => {
    const calls = db(Array.from({ length: 21 }, (_, i) => row(i + 1)))
    const page = await searchChinaUnits('  50%_ ', 40)
    expect(calls.or).toMatch(/model_label\.ilike\./)
    expect(calls.or).toMatch(/vin\.ilike\./)
    expect(calls.or).toMatch(/client_name\.ilike\./)
    // `%` y `_` del término no son comodines.
    expect(calls.or).toContain('50\\\\%\\\\_')
    expect(calls.range).toEqual([40, 60])
    expect(page.items).toHaveLength(20)
    expect(page.hasMore).toBe(true)
  })

  it('sin término no filtra', async () => {
    const calls = db([row(1)])
    await searchChinaUnits('   ')
    expect(calls.or).toBeUndefined()
  })

  it('lee el lugar en la venta sólo de las unidades de la página (acotado)', async () => {
    db(Array.from({ length: 21 }, (_, i) => row(i + 1)))
    await searchChinaUnits('')
    const passed = vi.mocked(readOrdinals).mock.calls[0]?.[1] as unknown[]
    expect(passed).toHaveLength(20)
  })

  it('un fallo de lectura lanza (no se disfraza de «sin unidades»)', async () => {
    db([], { message: 'boom' })
    await expect(searchChinaUnits('x')).rejects.toThrow(
      'No se pudieron buscar las unidades: boom',
    )
  })
})
