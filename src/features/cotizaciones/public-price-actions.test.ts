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
  recalculateAllUsaPublicPrices,
  recalculatePublicPricesAfterFormulaPublish,
  recalculatePublicPricesAfterRateChange,
  recalculatePublicPricesForOrigins,
} from './public-price-actions'

type Origin = 'usa' | 'china' | 'office'

interface Row {
  id: string
  price_usd?: number | null
  buy_now_price?: number | null
  public_price_usd?: number | null
}

interface BatchRow {
  id: string
  from: number | null
  to: number | null
  version_id: string | null
  blue: number | null
  official: number | null
}

interface Stub {
  /** Las filas vivas, las mismas para las tres tablas (ordenadas por id). */
  rows: Row[]
  /** El conteo falla (la primera lectura). */
  countError: { message: string } | null
  /** La lectura de la página con este índice (0 = primera) falla. */
  failPage: number | null
  slack: Record<string, number> | null
  /** La escritura del lote con este índice falla, para estos orígenes. */
  failBatch: { index: number; origins: Origin[] } | null
  /** Cuántas filas «escribe» la RPC por lote; por defecto, todas las del lote. */
  updatedOf: ((rows: BatchRow[]) => number) | null
}

interface Written {
  origin: Origin
  rows: BatchRow[]
}

function mockSupabase(over: Partial<Stub> = {}) {
  const stub: Stub = {
    rows: [
      { id: 'a', price_usd: 10000 },
      { id: 'b', price_usd: 20000 },
    ],
    countError: null,
    failPage: null,
    slack: {
      price_range_slack_usa: 0.15,
      price_range_slack_china: 0.15,
      price_range_slack_office: 0.15,
    },
    failBatch: null,
    updatedOf: null,
    ...over,
  }
  const written: Written[] = []
  /** Cursores con que se pidió cada página, por tabla. */
  const cursors: Record<string, string[]> = {}
  const batchesByOrigin: Record<string, number> = {}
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
      select: (_cols: string, opts?: { count?: string }) => {
        if (opts?.count) {
          return {
            limit: () => ({
              is: () =>
                Promise.resolve({
                  count: stub.countError ? null : stub.rows.length,
                  error: stub.countError,
                }),
            }),
          }
        }
        return {
          is: () => ({
            gt: (_col: string, cursor: string) => ({
              order: () => ({
                limit: (n: number) => ({
                  returns: () => {
                    const pages = (cursors[table] ??= [])
                    const index = pages.length
                    pages.push(cursor)
                    if (stub.failPage === index) {
                      return Promise.resolve({
                        data: null,
                        error: { message: 'net' },
                      })
                    }
                    const data = stub.rows
                      .filter((r) => r.id > cursor)
                      .sort((x, y) => (x.id < y.id ? -1 : 1))
                      .slice(0, n)
                    return Promise.resolve({ data, error: null })
                  },
                }),
              }),
            }),
          }),
        }
      },
    }
  })
  const rpc = vi.fn(
    (name: string, args: { p_origin: Origin; p_rows: BatchRow[] }) => {
      expect(name).toBe('apply_vehicle_public_prices')
      const index = batchesByOrigin[args.p_origin] ?? 0
      batchesByOrigin[args.p_origin] = index + 1
      if (
        stub.failBatch &&
        stub.failBatch.index === index &&
        stub.failBatch.origins.includes(args.p_origin)
      ) {
        return Promise.resolve({ data: null, error: { message: 'boom' } })
      }
      written.push({ origin: args.p_origin, rows: args.p_rows })
      return Promise.resolve({
        data: stub.updatedOf ? stub.updatedOf(args.p_rows) : args.p_rows.length,
        error: null,
      })
    },
  )
  vi.mocked(createClient).mockResolvedValue({
    from,
    rpc,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return { written, cursors, rpc }
}

/** `n` filas de USA con ids que ordenan como texto igual que como uuid. */
function usaRows(n: number): Row[] {
  return Array.from({ length: n }, (_, i) => ({
    id: String(i + 1).padStart(5, '0'),
    buy_now_price: 5000 + i,
    public_price_usd: null,
  }))
}

function rates() {
  vi.mocked(getExchangeRates).mockResolvedValue({
    blue: 10,
    official: 6.97,
  } as Awaited<ReturnType<typeof getExchangeRates>>)
}

describe('recalculateAllOfficePublicPrices — devuelve el fallo, no lo traga', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    rates()
  })

  it('todo escrito → null, con el sello (TC) puesto en cada fila del lote', async () => {
    const { written } = mockSupabase()
    expect(await recalculateAllOfficePublicPrices()).toBeNull()
    expect(written).toHaveLength(1)
    expect(written[0]!.origin).toBe('office')
    expect(written[0]!.rows).toHaveLength(2)
    expect(written[0]!.rows[0]).toMatchObject({
      id: 'a',
      blue: 10,
      official: 6.97,
      version_id: null,
    })
    expect(written[0]!.rows[0]!.from).not.toBeNull()
  })

  it('el lote no se pudo escribir → el mensaje dice que no se repreció ninguna y por qué', async () => {
    mockSupabase({ failBatch: { index: 0, origins: ['office'] } })
    expect(await recalculateAllOfficePublicPrices()).toBe(
      'Oficina: ninguna de las 2 filas se repreció; el primer lote no se pudo escribir (boom)',
    )
  })

  it('no se pudo contar → el mensaje lo dice', async () => {
    mockSupabase({ countError: { message: 'permission denied' } })
    expect(await recalculateAllOfficePublicPrices()).toMatch(
      /Oficina: no se pudieron leer las filas \(permission denied\)/,
    )
  })

  it('no se pudo leer la primera página → el mensaje lo dice', async () => {
    const { written } = mockSupabase({ failPage: 0 })
    expect(await recalculateAllOfficePublicPrices()).toBe(
      'Oficina: no se pudieron leer las filas (net)',
    )
    expect(written).toEqual([])
  })

  it('sin tipos de cambio: deja «sin precio» (lado seguro) y lo informa', async () => {
    vi.mocked(getExchangeRates).mockResolvedValue(null)
    const { written } = mockSupabase()
    expect(await recalculateAllOfficePublicPrices()).toMatch(
      /Oficina: no se pudieron leer los tipos de cambio/,
    )
    expect(written[0]!.rows.every((r) => r.from === null)).toBe(true)
  })

  it('sin filas vivas → null, sin escribir nada', async () => {
    const { written } = mockSupabase({ rows: [] })
    expect(await recalculateAllOfficePublicPrices()).toBeNull()
    expect(written).toEqual([])
  })
})

describe('recalculateAllUsaPublicPrices — recorre TODAS las filas por páginas de id', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    rates()
  })

  it('2.500 filas → tres lotes (1000, 1000, 500), el cursor avanza por id y termina en la página vacía', async () => {
    const { written, cursors } = mockSupabase({ rows: usaRows(2500) })
    expect(await recalculateAllUsaPublicPrices()).toBeNull()
    expect(written.map((w) => w.rows.length)).toEqual([1000, 1000, 500])
    expect(written.flatMap((w) => w.rows.map((r) => r.id))).toEqual(
      usaRows(2500).map((r) => r.id),
    )
    // Cuatro lecturas: tres con filas y la cuarta vacía, que es la que corta.
    expect(cursors.vehicles).toEqual([
      '00000000-0000-0000-0000-000000000000',
      '01000',
      '02000',
      '02500',
    ])
  })

  it('la fórmula publicada falta → cada fila va «sin precio», pero igual se recorren todas', async () => {
    const { written } = mockSupabase({ rows: usaRows(1200) })
    expect(await recalculateAllUsaPublicPrices()).toBeNull()
    expect(written.flatMap((w) => w.rows)).toHaveLength(1200)
    expect(written.flatMap((w) => w.rows).every((r) => r.from === null)).toBe(
      true,
    )
  })

  it('un lote a mitad no se pudo escribir → dice cuántas quedaron repreciadas y cuántas como estaban', async () => {
    const { written } = mockSupabase({
      rows: usaRows(2500),
      failBatch: { index: 1, origins: ['usa'] },
    })
    expect(await recalculateAllUsaPublicPrices()).toBe(
      'USA: se repreciaron 1000 de 2500 filas; el lote siguiente (1000 filas) no se pudo escribir (boom) y las 1500 restantes quedaron como estaban',
    )
    // Se corta ahí: no se intenta el tercer lote.
    expect(written).toHaveLength(1)
  })

  it('una página a mitad no se pudo leer → ídem, y no se escribe nada más', async () => {
    const { written } = mockSupabase({ rows: usaRows(2500), failPage: 1 })
    expect(await recalculateAllUsaPublicPrices()).toBe(
      'USA: se repreciaron 1000 de 2500 filas; el lote siguiente no se pudo leer (net) y las 1500 restantes quedaron como estaban',
    )
    expect(written).toHaveLength(1)
  })

  it('una fila que pasó a la papelera entre leer y escribir no es un fallo: se anota en consola', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockSupabase({ rows: usaRows(3), updatedOf: (rows) => rows.length - 1 })
    expect(await recalculateAllUsaPublicPrices()).toBeNull()
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(
        /recalculateAllUsaPublicPrices: 1 filas pasaron a la papelera/,
      ),
    )
  })
})

describe('recalculatePublicPricesForOrigins', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    rates()
  })

  it('sin fallos → null', async () => {
    mockSupabase()
    expect(await recalculatePublicPricesForOrigins(['office'])).toBeNull()
  })

  it('junta los fallos de varios orígenes', async () => {
    mockSupabase({ failBatch: { index: 0, origins: ['office', 'china'] } })
    const res = await recalculatePublicPricesForOrigins(['office', 'china'])
    expect(res).toMatch(/Oficina: ninguna de las 2 filas se repreció/)
    expect(res).toMatch(/China: ninguna de las 2 filas se repreció/)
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
    expect(new Set(written.map((w) => w.origin))).toEqual(
      new Set(['usa', 'china', 'office']),
    )
    const office = written.filter((w) => w.origin === 'office')
    expect(office).toHaveLength(1)
    expect(office[0]!.rows).toHaveLength(2)
    expect(office[0]!.rows[0]).toMatchObject({ blue: 10.5, official: 6.97 })
    expect(office[0]!.rows[0]!.from).not.toBeNull()
  })

  it('un fallo de Oficina se reporta, con USA y China ya escritos', async () => {
    const { written } = mockSupabase({
      failBatch: { index: 0, origins: ['office'] },
    })
    const res = await recalculatePublicPricesAfterRateChange()
    expect(res).toBe(
      'Oficina: ninguna de las 2 filas se repreció; el primer lote no se pudo escribir (boom)',
    )
    expect(written.some((w) => w.origin === 'usa')).toBe(true)
    expect(written.some((w) => w.origin === 'china')).toBe(true)
  })

  it('los fallos de varios orígenes se reportan juntos', async () => {
    mockSupabase({ failBatch: { index: 0, origins: ['usa', 'office'] } })
    const res = await recalculatePublicPricesAfterRateChange()
    expect(res).toMatch(/USA: ninguna de las 2 filas/)
    expect(res).toMatch(/Oficina: ninguna de las 2 filas/)
    expect(res).not.toMatch(/China/)
  })
})

describe('recalculatePublicPricesAfterFormulaPublish — Compra dealer USA', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('publicar la fórmula de dealer no toca ningún precio público: una compra dealer no tiene vehículo', async () => {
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
    expect(new Set(written.map((w) => w.origin))).toEqual(
      new Set(['usa', 'china', 'office']),
    )
  })
})
