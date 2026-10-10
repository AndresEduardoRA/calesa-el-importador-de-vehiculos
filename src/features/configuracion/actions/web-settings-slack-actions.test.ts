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
  recalculatePublicPricesForOrigins: vi.fn(() => Promise.resolve(null)),
}))

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { recalculatePublicPricesForOrigins } from '@/features/cotizaciones/public-price-actions'
import { updateWebSettings } from './settings-actions'

/** La fila vigente de `web_settings`: interruptor apagado, holguras en 0,15. */
const CURRENT = {
  whatsapp_fallback: '+59170000000',
  show_price_ranges: false,
  price_range_slack_usa: 0.15,
  price_range_slack_china: 0.15,
  price_range_slack_office: 0.15,
}

function mockSupabase(current: Partial<typeof CURRENT> = {}) {
  // `eq()` es thenable (el revert del interruptor se espera sin `.select()`) y
  // además encadena `.select().maybeSingle()` (el UPDATE principal).
  const update = vi.fn((..._args: unknown[]) => ({
    eq: () =>
      Object.assign(Promise.resolve({ error: null }), {
        select: () => ({
          maybeSingle: () => Promise.resolve({ data: { id: 1 }, error: null }),
        }),
      }),
  }))
  const from = vi.fn(() => ({
    select: () => ({
      eq: () => ({
        maybeSingle: () =>
          Promise.resolve({ data: { ...CURRENT, ...current }, error: null }),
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

describe('updateWebSettings — recálculo del precio público', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sin cambio de holgura no recalcula nada', async () => {
    mockSupabase()
    const res = await updateWebSettings(form())
    expect(res).toEqual({ ok: true })
    expect(recalculatePublicPricesForOrigins).not.toHaveBeenCalled()
  })

  it('recalcula sólo el origen cuya holgura cambió (China a 0)', async () => {
    mockSupabase()
    const res = await updateWebSettings(form({ price_range_slack_china: '0' }))
    expect(res).toEqual({ ok: true })
    expect(recalculatePublicPricesForOrigins).toHaveBeenCalledTimes(1)
    expect(recalculatePublicPricesForOrigins).toHaveBeenCalledWith(['china'])
  })

  it('varios orígenes cambiados se recalculan juntos', async () => {
    mockSupabase()
    await updateWebSettings(
      form({ price_range_slack_usa: '0.2', price_range_slack_office: '0' }),
    )
    expect(recalculatePublicPricesForOrigins).toHaveBeenCalledWith([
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
        eq: () =>
          Object.assign(Promise.resolve({ error: null }), {
            select: () => ({
              maybeSingle: () =>
                Promise.resolve({ data: { id: 1 }, error: null }),
            }),
          }),
      }
    })
    vi.mocked(recalculatePublicPricesForOrigins).mockImplementationOnce(() => {
      order.push('recalc')
      return Promise.resolve(null)
    })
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
      expect(recalculatePublicPricesForOrigins).not.toHaveBeenCalled()
    },
  )

  it('una holgura fuera de 0 a 1 se rechaza sin recalcular', async () => {
    const { update } = mockSupabase()
    const res = await updateWebSettings(
      form({ price_range_slack_china: '1.5' }),
    )
    expect(res.error).toMatch(/holgura de China/)
    expect(update).not.toHaveBeenCalled()
    expect(recalculatePublicPricesForOrigins).not.toHaveBeenCalled()
  })

  describe('interruptor show_price_ranges', () => {
    it('prenderlo (false → true) recalcula los tres orígenes en el mismo guardado', async () => {
      mockSupabase()
      const res = await updateWebSettings(form({ show_price_ranges: 'true' }))
      expect(res).toEqual({ ok: true })
      expect(recalculatePublicPricesForOrigins).toHaveBeenCalledTimes(1)
      expect(recalculatePublicPricesForOrigins).toHaveBeenCalledWith([
        'usa',
        'china',
        'office',
      ])
    })

    it('prendido + holgura cambiada no duplica: una sola llamada, un origen una vez', async () => {
      mockSupabase()
      await updateWebSettings(
        form({ show_price_ranges: 'true', price_range_slack_china: '0' }),
      )
      expect(recalculatePublicPricesForOrigins).toHaveBeenCalledTimes(1)
      const [origins] = vi.mocked(recalculatePublicPricesForOrigins).mock
        .calls[0]!
      expect([...origins].sort()).toEqual(['china', 'office', 'usa'])
    })

    it('apagarlo (true → false) no recalcula nada', async () => {
      mockSupabase({ show_price_ranges: true })
      const res = await updateWebSettings(form({ show_price_ranges: 'false' }))
      expect(res).toEqual({ ok: true })
      expect(recalculatePublicPricesForOrigins).not.toHaveBeenCalled()
    })

    it('ya prendido y guardado de nuevo no recalcula', async () => {
      mockSupabase({ show_price_ranges: true })
      const res = await updateWebSettings(form({ show_price_ranges: 'true' }))
      expect(res).toEqual({ ok: true })
      expect(recalculatePublicPricesForOrigins).not.toHaveBeenCalled()
    })

    it('apagarlo con una holgura cambiada recalcula sólo esa holgura', async () => {
      mockSupabase({ show_price_ranges: true })
      await updateWebSettings(
        form({ show_price_ranges: 'false', price_range_slack_usa: '0.2' }),
      )
      expect(recalculatePublicPricesForOrigins).toHaveBeenCalledWith(['usa'])
    })

    it('si el recálculo falla, el guardado devuelve el error y el interruptor vuelve a apagado', async () => {
      const { update } = mockSupabase()
      vi.mocked(recalculatePublicPricesForOrigins).mockResolvedValueOnce(
        'USA: 3 de 66 filas no se pudieron escribir',
      )
      const res = await updateWebSettings(form({ show_price_ranges: 'true' }))
      expect(res.error).toMatch(/USA: 3 de 66 filas no se pudieron escribir/)
      expect(res.error).toMatch(/quedó apagado/)
      expect(res).not.toHaveProperty('ok')
      // El guardado principal, y después el revert del interruptor.
      expect(update).toHaveBeenCalledTimes(2)
      expect(update.mock.calls[1]![0]).toMatchObject({
        show_price_ranges: false,
      })
    })

    it('si falla el recálculo por una holgura (sin prender nada) no toca el interruptor', async () => {
      const { update } = mockSupabase({ show_price_ranges: true })
      vi.mocked(recalculatePublicPricesForOrigins).mockResolvedValueOnce(
        'China: 1 de 12 filas no se pudieron escribir',
      )
      const res = await updateWebSettings(
        form({ show_price_ranges: 'true', price_range_slack_china: '0' }),
      )
      expect(res.error).toMatch(/China: 1 de 12/)
      expect(update).toHaveBeenCalledTimes(1)
    })
  })
})
