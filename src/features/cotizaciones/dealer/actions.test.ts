import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/claims', () => ({ getSessionUser: vi.fn() }))
vi.mock('@/features/cotizaciones/queries/formula-versions', () => ({
  checkFormulaVersion: vi.fn(),
}))
vi.mock('@/features/cotizaciones/queries/card-template-versions', () => ({
  getPublishedCardTemplateVersionId: vi.fn(),
}))

import { revalidatePath } from 'next/cache'
import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { checkFormulaVersion } from '@/features/cotizaciones/queries/formula-versions'
import { getPublishedCardTemplateVersionId } from '@/features/cotizaciones/queries/card-template-versions'
import type { DealerFormulaParams } from '@/features/configuracion/lib/quote-formula'
import {
  defaultDealerPairInputs,
  type DealerPairInputs,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import {
  DEALER_PAIR_PER_CONTAINER_COLUMNS,
  DEALER_PAIR_WRITTEN_SHARED_COLUMNS,
} from '@/features/cotizaciones/dealer/lib/dealer-pair-columns'
import { saveDealerQuotePair, updateDealerQuotePair } from './actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>
interface DbError {
  code?: string
  message: string
}

const V1: DealerFormulaParams = {
  quote_dealer_transport_20: 9000,
  quote_dealer_transport_40: 5300,
  quote_dealer_hybrid_export_20: 1200,
  quote_dealer_hybrid_export_40: 600,
  quote_dealer_fees_percent: 0.1,
  quote_dealer_crane: 1200,
  quote_dealer_commission: 1000,
  quote_dealer_documentation: 700,
  quote_transfer_percent: 0.04,
  quote_gasoline_dp_factor: 1,
  quote_sure_percent: 0.02,
  quote_flete: 900,
  quote_gto_pto: 35,
  quote_gto_garage: 200,
  quote_utility: 20,
  quote_policy_garage_invoice: 100,
  quote_policy_agencia: 150,
  quote_policy_gas_and_sao: 70,
  quote_policy_sales_invoice: 300,
  quote_policy_storage: 160,
  quote_ga_percent: 0.05,
  quote_iva_percent: 0.1494,
  quote_ice_percent: 0.15,
}
const RATES = { official_dollar: 11.84, blue_dollar: 12.3 }

const PAIR_ID = '11111111-1111-4111-8111-111111111111'
const SEEN = '2026-11-04T16:46:03.605304+00:00'
const LINKS = { title: 'RAV4 dealer Miami', formula_version_id: 'v1' }

function pair(over: Partial<DealerPairInputs> = {}): DealerPairInputs {
  return {
    ...defaultDealerPairInputs(V1, RATES),
    dealer_price: 65000,
    ...over,
  }
}

interface Db {
  /** Lo que `.insert(...).select(...)` devuelve. */
  inserted?: { data: unknown; error: DbError | null }
  /** Lo que devuelve el `rpc`. */
  rpcError?: DbError | null
  /** ¿Quedan filas de la pareja? (la lectura de existencia del camino de error). */
  pairStillThere?: boolean
}

function supabaseWith(db: Db = {}) {
  const insert = vi.fn().mockReturnValue({
    select: vi.fn().mockResolvedValue(
      db.inserted ?? {
        data: [
          { id: 'id-20', dealer_container: 20 },
          { id: 'id-40', dealer_container: 40 },
        ],
        error: null,
      },
    ),
  })
  const rpc = vi
    .fn()
    .mockResolvedValue({ data: null, error: db.rpcError ?? null })
  const existence = vi.fn().mockResolvedValue({
    data: db.pairStillThere ? { id: 'id-20' } : null,
    error: null,
  })
  const select = vi.fn().mockReturnValue({
    eq: vi.fn().mockReturnValue({
      limit: vi.fn().mockReturnValue({ maybeSingle: existence }),
    }),
  })
  const from = vi.fn().mockReturnValue({ insert, select })
  vi.mocked(mockedCreateClient).mockResolvedValue({
    from,
    rpc,
  } as unknown as FakeSupabase)
  return { insert, rpc, existence, from }
}

beforeEach(() => {
  vi.mocked(mockedCreateClient).mockReset()
  vi.mocked(revalidatePath).mockReset()
  vi.mocked(getSessionUser).mockReset()
  vi.mocked(getSessionUser).mockResolvedValue({
    id: 'user-1',
  } as unknown as Awaited<ReturnType<typeof getSessionUser>>)
  vi.mocked(checkFormulaVersion).mockReset()
  vi.mocked(checkFormulaVersion).mockResolvedValue(null)
  vi.mocked(getPublishedCardTemplateVersionId).mockReset()
  vi.mocked(getPublishedCardTemplateVersionId).mockResolvedValue('tpl-1')
})

describe('saveDealerQuotePair', () => {
  it('un solo insert con las dos filas: mismo dealer_pair_id, mismo destino, plantilla y autor', async () => {
    const { insert } = supabaseWith()
    const res = await saveDealerQuotePair(pair(), LINKS, '  Miami ')

    expect(res).toEqual({ id: 'id-20' })
    expect(insert).toHaveBeenCalledTimes(1)
    const rows = insert.mock.calls[0]?.[0] as Record<string, unknown>[]
    expect(rows).toHaveLength(2)
    expect(rows.map((r) => r['dealer_container'])).toEqual([20, 40])
    expect(rows[0]?.['dealer_pair_id']).toMatch(/^[0-9a-f-]{36}$/)
    expect(rows[0]?.['dealer_pair_id']).toBe(rows[1]?.['dealer_pair_id'])
    for (const row of rows) {
      expect(row).toMatchObject({
        import_source: 'dealer',
        dealer_destination: 'Miami',
        card_template_version_id: 'tpl-1',
        created_by: 'user-1',
        formula_version_id: 'v1',
      })
    }
    expect(rows[0]?.['transport']).toBe(9000)
    expect(rows[1]?.['transport']).toBe(5300)
    expect(revalidatePath).toHaveBeenCalledWith('/cotizaciones')
  })

  it('la fórmula y la plantilla se resuelven UNA vez para las dos filas', async () => {
    supabaseWith()
    await saveDealerQuotePair(pair(), LINKS, null)
    expect(checkFormulaVersion).toHaveBeenCalledTimes(1)
    expect(checkFormulaVersion).toHaveBeenCalledWith('v1', 'dealer')
    expect(getPublishedCardTemplateVersionId).toHaveBeenCalledTimes(1)
  })

  it('un destino vacío se guarda null', async () => {
    const { insert } = supabaseWith()
    await saveDealerQuotePair(pair(), LINKS, '   ')
    const rows = insert.mock.calls[0]?.[0] as Record<string, unknown>[]
    expect(rows.map((r) => r['dealer_destination'])).toEqual([null, null])
  })

  it('redirige al id de la de 20 pies aunque el RETURNING venga en otro orden', async () => {
    supabaseWith({
      inserted: {
        data: [
          { id: 'id-40', dealer_container: 40 },
          { id: 'id-20', dealer_container: 20 },
        ],
        error: null,
      },
    })
    expect(await saveDealerQuotePair(pair(), LINKS, null)).toEqual({
      id: 'id-20',
    })
  })

  it('sin sesión no escribe nada', async () => {
    const { insert } = supabaseWith()
    vi.mocked(getSessionUser).mockResolvedValue(null)
    expect(await saveDealerQuotePair(pair(), LINKS, null)).toEqual({
      error: 'No autenticado',
    })
    expect(insert).not.toHaveBeenCalled()
  })

  it('una pareja inválida no llega a la base', async () => {
    const { insert } = supabaseWith()
    const res = await saveDealerQuotePair(
      pair({ transport_40: -5 }),
      LINKS,
      null,
    )
    expect(res.error).toMatch(/montos/)
    expect(insert).not.toHaveBeenCalled()
    expect(checkFormulaVersion).not.toHaveBeenCalled()
  })

  it('una versión de fórmula que no es de dealer frena el alta', async () => {
    const { insert } = supabaseWith()
    vi.mocked(checkFormulaVersion).mockResolvedValue('La versión no sirve')
    expect(await saveDealerQuotePair(pair(), LINKS, null)).toEqual({
      error: 'La versión no sirve',
    })
    expect(insert).not.toHaveBeenCalled()
  })

  it('el error del insert (p. ej. el 23514 del commit) llega tal cual y no revalida', async () => {
    supabaseWith({
      inserted: {
        data: null,
        error: { code: '23514', message: 'pareja sola' },
      },
    })
    expect(await saveDealerQuotePair(pair(), LINKS, null)).toEqual({
      error: 'pareja sola',
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('si no vuelven las dos filas, no dice que guardó', async () => {
    supabaseWith({
      inserted: {
        data: [{ id: 'id-20', dealer_container: 20 }],
        error: null,
      },
    })
    expect((await saveDealerQuotePair(pair(), LINKS, null)).error).toMatch(
      /No se pudo guardar/,
    )
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})

describe('updateDealerQuotePair', () => {
  it('llama al RPC con la pareja, el updated_at tal cual lo leyó el editor y los dos jsonb exactos', async () => {
    const { rpc } = supabaseWith()
    const res = await updateDealerQuotePair(
      PAIR_ID,
      SEEN,
      pair({ transport_20: 9600, transport_40: 5800 }),
      LINKS,
      'Miami',
    )

    expect(res).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledTimes(1)
    const [name, args] = rpc.mock.calls[0] as [
      string,
      {
        p_pair_id: string
        p_expected_updated_at: string
        p_shared: Record<string, unknown>
        p_per_container: Record<string, Record<string, unknown>>
      },
    ]
    expect(name).toBe('update_dealer_quote_pair')
    expect(args.p_pair_id).toBe(PAIR_ID)
    // El string, no un Date: sin los microsegundos cada guardado daría 409.
    expect(args.p_expected_updated_at).toBe(SEEN)
    expect(Object.keys(args.p_shared).sort()).toEqual(
      [...DEALER_PAIR_WRITTEN_SHARED_COLUMNS].sort(),
    )
    expect(Object.keys(args.p_per_container).sort()).toEqual(['20', '40'])
    expect(Object.keys(args.p_per_container['20'] ?? {}).sort()).toEqual(
      [...DEALER_PAIR_PER_CONTAINER_COLUMNS].sort(),
    )
    expect(args.p_shared).toMatchObject({
      dealer_destination: 'Miami',
      // Vuelve a fijar la plantilla publicada en las dos.
      card_template_version_id: 'tpl-1',
      formula_version_id: 'v1',
    })
    expect(args.p_per_container['20']).toMatchObject({ transport: 9600 })
    expect(args.p_per_container['40']).toMatchObject({ transport: 5800 })
  })

  it('el éxito revalida y no hace ninguna lectura de más', async () => {
    const { existence, from } = supabaseWith()
    await updateDealerQuotePair(PAIR_ID, SEEN, pair(), LINKS, null)
    expect(revalidatePath).toHaveBeenCalledWith('/cotizaciones')
    expect(existence).not.toHaveBeenCalled()
    expect(from).not.toHaveBeenCalled()
  })

  it('PT409 es un conflicto: lleva conflict:true, el aviso, y no revalida', async () => {
    supabaseWith({
      rpcError: { code: 'PT409', message: 'cambió en otra pestaña' },
    })
    expect(
      await updateDealerQuotePair(PAIR_ID, SEEN, pair(), LINKS, null),
    ).toEqual({
      error: 'Alguien guardó esta cotización mientras la editabas.',
      conflict: true,
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('42501 es «sin permiso», NUNCA un conflicto, y no busca si existe', async () => {
    const { existence } = supabaseWith({
      rpcError: { code: '42501', message: 'sin permiso para editar' },
    })
    const res = await updateDealerQuotePair(PAIR_ID, SEEN, pair(), LINKS, null)
    expect(res).toEqual({
      error: 'No tenés permiso para editar esta cotización.',
    })
    expect(res).not.toHaveProperty('conflict')
    expect(existence).not.toHaveBeenCalled()
  })

  it('una pareja borrada dice «ya no existe» y no es un conflicto', async () => {
    supabaseWith({
      rpcError: { code: 'P0001', message: 'cotización no encontrada' },
      pairStillThere: false,
    })
    const res = await updateDealerQuotePair(PAIR_ID, SEEN, pair(), LINKS, null)
    expect(res).toEqual({ error: 'La cotización ya no existe.' })
    expect(res).not.toHaveProperty('conflict')
  })

  it('otro error con la pareja viva llega con el mensaje de la base', async () => {
    supabaseWith({
      rpcError: { code: '22023', message: 'p_shared tiene que traer…' },
      pairStillThere: true,
    })
    expect(
      await updateDealerQuotePair(PAIR_ID, SEEN, pair(), LINKS, null),
    ).toEqual({ error: 'p_shared tiene que traer…' })
  })

  it('una pareja inválida no llega al RPC', async () => {
    const { rpc } = supabaseWith()
    const res = await updateDealerQuotePair(
      PAIR_ID,
      SEEN,
      pair({ hybrid_export_20: 1200, hybrid_export_40: null }),
      LINKS,
      null,
    )
    expect(res.error).toMatch(/uno solo/)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('sin sesión no llama al RPC', async () => {
    const { rpc } = supabaseWith()
    vi.mocked(getSessionUser).mockResolvedValue(null)
    expect(
      await updateDealerQuotePair(PAIR_ID, SEEN, pair(), LINKS, null),
    ).toEqual({ error: 'No autenticado' })
    expect(rpc).not.toHaveBeenCalled()
  })
})
