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
  recalculatePublicPricesAfterFormulaPublish,
  recalculatePublicPricesAfterRateChange,
  recalculatePublicPricesForOrigins,
} from './public-price-actions'

interface Stub {
  rows: { id: string; price_usd: number | null }[] | null
  rowsError: { message: string } | null
  slack: Record<string, number> | null
  /** ids cuyo UPDATE devuelve error */
  failIds: string[]
  /** tablas cuyos UPDATE devuelven error (todas sus filas) */
  failTables: string[]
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
    failTables: [],
    ...over,
  }
  const written: {
    table: string
    id: string
    cols: Record<string, unknown>
  }[] = []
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
          written.push({ table, id, cols })
          return Promise.resolve({
            error:
              stub.failIds.includes(id) || stub.failTables.includes(table)
                ? { message: 'boom' }
                : null,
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

describe('recalculatePublicPricesAfterRateChange — un movimiento del TC', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getExchangeRates).mockResolvedValue({
      blue: 10.5,
      official: 6.97,
    } as Awaited<ReturnType<typeof getExchangeRates>>)
  })

  it('recalcula los tres orígenes, Oficina incluida, con el TC nuevo en el sello', async () => {
    const { written } = mockSupabase()
    expect(await recalculatePublicPricesAfterRateChange()).toBeNull()
    expect(new Set(written.map((w) => w.table))).toEqual(
      new Set(['vehicles', 'catalog_vehicles', 'office_vehicles']),
    )
    const office = written.filter((w) => w.table === 'office_vehicles')
    expect(office).toHaveLength(2)
    expect(office[0]!.cols).toMatchObject({
      public_price_blue: 10.5,
      public_price_official: 6.97,
    })
    expect(office[0]!.cols.public_price_from_usd).not.toBeNull()
  })

  it('un fallo de Oficina se reporta, con USA y China ya escritos', async () => {
    const { written } = mockSupabase({ failTables: ['office_vehicles'] })
    const res = await recalculatePublicPricesAfterRateChange()
    expect(res).toBe('Oficina: 2 de 2 filas no se pudieron escribir')
    expect(written.some((w) => w.table === 'vehicles')).toBe(true)
    expect(written.some((w) => w.table === 'catalog_vehicles')).toBe(true)
  })

  it('los fallos de varios orígenes se reportan juntos', async () => {
    mockSupabase({ failTables: ['vehicles', 'office_vehicles'] })
    const res = await recalculatePublicPricesAfterRateChange()
    expect(res).toMatch(/USA: 2 de 2 filas/)
    expect(res).toMatch(/Oficina: 2 de 2 filas/)
    expect(res).not.toMatch(/China/)
  })
})

describe('recalculatePublicPricesAfterFormulaPublish — Compra directa USA', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('publicar la fórmula de dealer no toca ningún precio público: una compra directa no tiene vehículo', async () => {
    const { written } = mockSupabase()
    await recalculatePublicPricesAfterFormulaPublish('dealer')
    expect(written).toEqual([])
    expect(vi.mocked(createClient)).not.toHaveBeenCalled()
  })

  it('el sello por movimiento del TC sigue siendo de los tres orígenes con vehículo, sin dealer', async () => {
    vi.mocked(getExchangeRates).mockResolvedValue({
      blue: 10.5,
      official: 6.97,
    } as Awaited<ReturnType<typeof getExchangeRates>>)
    const { written } = mockSupabase()
    await recalculatePublicPricesAfterRateChange()
    expect(new Set(written.map((w) => w.table))).toEqual(
      new Set(['vehicles', 'catalog_vehicles', 'office_vehicles']),
    )
  })
})
