import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/claims', () => ({
  getSessionUser: vi.fn(() => Promise.resolve({ id: 'u1' })),
}))
vi.mock('@/features/auth/lib/auth', () => ({
  checkAdminOrOwner: vi.fn(() => Promise.resolve(null)),
}))
vi.mock('@/features/cotizaciones/public-price-actions', () => ({
  recalculatePublicPricesAfterFormulaPublish: vi.fn(),
  recalculatePublicPricesAfterRateChange: vi.fn(),
  recalculatePublicPricesAfterSlackChange: vi.fn(() => Promise.resolve()),
}))

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { recalculatePublicPricesAfterSlackChange } from '@/features/cotizaciones/public-price-actions'
import { updateWebSettings } from './settings-actions'

/** La fila vigente de `web_settings`: las tres holguras en 0,15. */
const CURRENT = {
  whatsapp_fallback: '+59170000000',
  price_range_slack_usa: 0.15,
  price_range_slack_china: 0.15,
  price_range_slack_office: 0.15,
}

function mockSupabase() {
  const update = vi.fn(() => ({
    eq: () => ({
      select: () => ({
        maybeSingle: () => Promise.resolve({ data: { id: 1 }, error: null }),
      }),
    }),
  }))
  const from = vi.fn(() => ({
    select: () => ({
      eq: () => ({
        maybeSingle: () => Promise.resolve({ data: CURRENT, error: null }),
      }),
    }),
    update,
  }))
  vi.mocked(createClient).mockResolvedValue({
    from,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return { update }
}

function form(over: Record<string, string> = {}) {
  const base: Record<string, string> = {
    site_name: 'El Importador',
    whatsapp_fallback: '+59170000000',
    office_address: '',
    office_city: '',
    office_hours: '',
    facebook_url: '',
    tiktok_url: '',
    legal_business_name: '',
    tax_id: '',
    show_usa: 'true',
    show_china: 'true',
    show_office: 'true',
    show_prices_bob: 'true',
    show_price_ranges: 'false',
    price_range_slack_usa: '0.15',
    price_range_slack_china: '0.15',
    price_range_slack_office: '0.15',
    ...over,
  }
  const fd = new FormData()
  for (const [k, v] of Object.entries(base)) {
    fd.set(k, v)
  }
  return fd
}

describe('updateWebSettings — holgura y recálculo del precio público', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sin cambio de holgura no recalcula nada', async () => {
    mockSupabase()
    const res = await updateWebSettings(form())
    expect(res).toEqual({ ok: true })
    expect(recalculatePublicPricesAfterSlackChange).not.toHaveBeenCalled()
  })

  it('recalcula sólo el origen cuya holgura cambió (China a 0)', async () => {
    mockSupabase()
    const res = await updateWebSettings(form({ price_range_slack_china: '0' }))
    expect(res).toEqual({ ok: true })
    expect(recalculatePublicPricesAfterSlackChange).toHaveBeenCalledTimes(1)
    expect(recalculatePublicPricesAfterSlackChange).toHaveBeenCalledWith([
      'china',
    ])
  })

  it('varios orígenes cambiados se recalculan juntos', async () => {
    mockSupabase()
    await updateWebSettings(
      form({ price_range_slack_usa: '0.2', price_range_slack_office: '0' }),
    )
    expect(recalculatePublicPricesAfterSlackChange).toHaveBeenCalledWith([
      'usa',
      'office',
    ])
  })

  it('recalcula después de escribir web_settings y antes de revalidar la pantalla', async () => {
    const { update } = mockSupabase()
    const order: string[] = []
    update.mockImplementationOnce(() => {
      order.push('update')
      return {
        eq: () => ({
          select: () => ({
            maybeSingle: () =>
              Promise.resolve({ data: { id: 1 }, error: null }),
          }),
        }),
      }
    })
    vi.mocked(recalculatePublicPricesAfterSlackChange).mockImplementationOnce(
      () => {
        order.push('recalc')
        return Promise.resolve()
      },
    )
    vi.mocked(revalidatePath).mockImplementation(() => {
      order.push('revalidate')
    })
    await updateWebSettings(form({ price_range_slack_usa: '0' }))
    expect(order.slice(0, 3)).toEqual(['update', 'recalc', 'revalidate'])
  })

  it.each(['', '   '])(
    'una holgura vacía (%j) se rechaza: no se publica «precio único» en silencio',
    async (empty) => {
      const { update } = mockSupabase()
      const res = await updateWebSettings(
        form({ price_range_slack_usa: empty }),
      )
      expect(res.error).toMatch(/holgura de USA/)
      expect(update).not.toHaveBeenCalled()
      expect(recalculatePublicPricesAfterSlackChange).not.toHaveBeenCalled()
    },
  )

  it('una holgura fuera de 0 a 1 se rechaza sin recalcular', async () => {
    const { update } = mockSupabase()
    const res = await updateWebSettings(
      form({ price_range_slack_china: '1.5' }),
    )
    expect(res.error).toMatch(/holgura de China/)
    expect(update).not.toHaveBeenCalled()
    expect(recalculatePublicPricesAfterSlackChange).not.toHaveBeenCalled()
  })
})
