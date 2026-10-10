import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/configuracion/queries/exchange-rates', () => ({
  getExchangeRates: vi.fn(),
}))
vi.mock('@/features/cotizaciones/queries/formula-versions', () => ({
  getPublishedFormulaVersion: vi.fn(() => Promise.resolve(null)),
}))

import { createClient } from '@/lib/supabase/server'
import { getExchangeRates } from '@/features/configuracion/queries/exchange-rates'
import {
  recalculateAllOfficePublicPrices,
  recalculatePublicPricesForOrigins,
} from './public-price-actions'

interface Stub {
  rows: { id: string; price_usd: number | null }[] | null
  rowsError: { message: string } | null
  slack: Record<string, number> | null
  /** ids cuyo UPDATE devuelve error */
  failIds: string[]
}

function mockSupabase(over: Partial<Stub> = {}) {
  const stub: Stub = {
    rows: [
      { id: 'a', price_usd: 10000 },
      { id: 'b', price_usd: 20000 },
    ],
    rowsError: null,
    slack: {
      price_range_slack_usa: 0.15,
      price_range_slack_china: 0.15,
      price_range_slack_office: 0.15,
    },
    failIds: [],
    ...over,
  }
  const written: { id: string; cols: Record<string, unknown> }[] = []
  const from = vi.fn((table: string) => {
    if (table === 'web_settings') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: stub.slack }),
          }),
        }),
      }
    }
    return {
      select: () => ({
        is: () => ({
          returns: () =>
            Promise.resolve({ data: stub.rows, error: stub.rowsError }),
        }),
      }),
      update: (cols: Record<string, unknown>) => ({
        eq: (_col: string, id: string) => {
          written.push({ id, cols })
          return Promise.resolve({
            error: stub.failIds.includes(id) ? { message: 'boom' } : null,
          })
        },
      }),
    }
  })
  vi.mocked(createClient).mockResolvedValue({
    from,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return { written }
}

describe('recalculateAllOfficePublicPrices — devuelve el fallo, no lo traga', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getExchangeRates).mockResolvedValue({
      blue: 10,
      official: 6.97,
    } as Awaited<ReturnType<typeof getExchangeRates>>)
  })

  it('todo escrito → null, con el sello (TC) puesto en cada fila', async () => {
    const { written } = mockSupabase()
    expect(await recalculateAllOfficePublicPrices()).toBeNull()
    expect(written).toHaveLength(2)
    expect(written[0]!.cols).toMatchObject({
      public_price_blue: 10,
      public_price_official: 6.97,
      public_price_version_id: null,
    })
    expect(written[0]!.cols.public_price_from_usd).not.toBeNull()
  })

  it('una fila que no se pudo escribir → el mensaje cuenta cuántas', async () => {
    mockSupabase({ failIds: ['b'] })
    expect(await recalculateAllOfficePublicPrices()).toBe(
      'Oficina: 1 de 2 filas no se pudieron escribir',
    )
  })

  it('no se pudo leer la lista → el mensaje lo dice', async () => {
    mockSupabase({ rows: null, rowsError: { message: 'permission denied' } })
    expect(await recalculateAllOfficePublicPrices()).toMatch(
      /Oficina: no se pudieron leer las filas \(permission denied\)/,
    )
  })

  it('sin tipos de cambio: deja «sin precio» (lado seguro) y lo informa', async () => {
    vi.mocked(getExchangeRates).mockResolvedValue(null)
    const { written } = mockSupabase()
    expect(await recalculateAllOfficePublicPrices()).toMatch(
      /Oficina: no se pudieron leer los tipos de cambio/,
    )
    expect(written.every((w) => w.cols.public_price_from_usd === null)).toBe(
      true,
    )
  })
})

describe('recalculatePublicPricesForOrigins', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getExchangeRates).mockResolvedValue({
      blue: 10,
      official: 6.97,
    } as Awaited<ReturnType<typeof getExchangeRates>>)
  })

  it('sin fallos → null', async () => {
    mockSupabase()
    expect(await recalculatePublicPricesForOrigins(['office'])).toBeNull()
  })

  it('junta los fallos de varios orígenes', async () => {
    mockSupabase({ failIds: ['a'] })
    const res = await recalculatePublicPricesForOrigins(['office', 'china'])
    expect(res).toMatch(/Oficina: 1 de 2 filas/)
    expect(res).toMatch(/China: 1 de 2 filas/)
  })
})
