import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import {
  discardCardTemplateDraft,
  loadCardTemplateVersionIntoDraft,
  saveCardTemplateDraft,
} from './card-template-actions'
import { draftDigest } from '@/features/cotizaciones/lib/card-templates/draft-digest'
import { OFFICE_CARD_TEMPLATE_V1 } from '@/features/cotizaciones/lib/card-templates/seed/office'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

/**
 * `saveCardTemplateDraft`/`loadCardTemplateVersionIntoDraft`/
 * `discardCardTemplateDraft` (docs/rediseno/plantillas-tarjeta-plan.md,
 * decisión 4 y §7.c, commit 11 de §14): el chequeo de `expectedDraft` es la
 * capa TS que evita que la segunda pestaña pise en silencio a la primera —
 * la RPC no compara nada (§10 caso 4). Mismo mock de Supabase que
 * `web-articles-actions.test.ts`: `profiles` resuelve `checkAdminOrOwner()`
 * (siempre admin acá, no es lo que se está probando) y
 * `quote_card_template_versions` sirve las distintas formas de `select`
 * sobre la misma tabla por sus filtros `.eq()`.
 */

const ADMIN = { id: 'admin-1', role: 'admin', is_blocked: false }

interface CardRow {
  id: string
  import_source: string
  status: string
  definition: unknown
  created_by: string | null
  created_at: string
}

function fakeSupabase(opts: {
  rows: CardRow[]
  profiles?: Array<{ id: string; full_name: string }>
  rpcOk?: unknown
}): { supabase: FakeSupabase; rpcCalls: Array<[string, unknown]> } {
  const rpcCalls: Array<[string, unknown]> = []

  function queryBuilder(rows: Array<Record<string, unknown>>) {
    const filters: Record<string, unknown> = {}
    const builder = {
      eq(col: string, val: unknown) {
        filters[col] = val
        return builder
      },
      async maybeSingle() {
        const match = rows.find((r) =>
          Object.entries(filters).every(([k, v]) => r[k] === v),
        )
        return { data: match ?? null, error: null }
      },
      async single() {
        const match = rows.find((r) =>
          Object.entries(filters).every(([k, v]) => r[k] === v),
        )
        return match
          ? { data: match, error: null }
          : { data: null, error: { message: 'not found' } }
      },
    }
    return builder
  }

  const from = vi.fn((table: string) => {
    if (table === 'profiles') {
      return {
        select: vi.fn(() =>
          queryBuilder([
            ADMIN,
            ...(opts.profiles ?? []).map((p) => ({ ...p, role: 'admin' })),
          ]),
        ),
      }
    }
    if (table === 'quote_card_template_versions') {
      return {
        select: vi.fn(() =>
          queryBuilder(opts.rows as unknown as Record<string, unknown>[]),
        ),
      }
    }
    throw new Error(`unexpected table ${table}`)
  })

  const supabase = {
    auth: {
      getClaims: vi.fn().mockResolvedValue({
        data: { claims: { sub: ADMIN.id } },
        error: null,
      }),
    },
    from,
    rpc: vi.fn(async (fn: string, params: unknown) => {
      rpcCalls.push([fn, params])
      if (fn === 'quote_card_template_save_draft') {
        return { data: opts.rpcOk ?? 'new-draft-id', error: null }
      }
      if (fn === 'quote_card_template_discard_draft') {
        return { data: null, error: null }
      }
      throw new Error(`unexpected rpc ${fn}`)
    }),
  } as unknown as FakeSupabase

  return { supabase, rpcCalls }
}

const PUBLISHED: CardRow = {
  id: 'published-1',
  import_source: 'office',
  status: 'published',
  definition: OFFICE_CARD_TEMPLATE_V1,
  created_by: null,
  created_at: '2026-01-01T00:00:00Z',
}

function draftRow(overrides: Partial<CardRow> = {}): CardRow {
  return {
    id: 'draft-1',
    import_source: 'office',
    status: 'draft',
    definition: OFFICE_CARD_TEMPLATE_V1,
    created_by: 'ana-1',
    created_at: new Date().toISOString(),
    ...overrides,
  }
}

describe('saveCardTemplateDraft — expectedDraft (decisión 4, §7.c)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sin borrador todavía y expectedDraft {id:null, digest:null}: guarda sin conflicto', async () => {
    const { supabase, rpcCalls } = fakeSupabase({ rows: [PUBLISHED] })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const res = await saveCardTemplateDraft(
      'office',
      OFFICE_CARD_TEMPLATE_V1,
      PUBLISHED.id,
      undefined,
      undefined,
      { id: null, digest: null },
    )

    expect(res).toEqual({ ok: true, draftId: 'new-draft-id' })
    expect(rpcCalls).toHaveLength(1)
  })

  it('apareció un borrador donde no había (otra pestaña ya guardó): rechaza sin llamar la RPC', async () => {
    const existing = draftRow()
    const { supabase, rpcCalls } = fakeSupabase({
      rows: [PUBLISHED, existing],
      profiles: [{ id: 'ana-1', full_name: 'Ana' }],
    })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const res = await saveCardTemplateDraft(
      'office',
      OFFICE_CARD_TEMPLATE_V1,
      PUBLISHED.id,
      undefined,
      undefined,
      { id: null, digest: null },
    )

    expect(res).toEqual({
      error: expect.stringContaining('cambió desde que abriste esta pestaña'),
    })
    expect(res).toEqual({ error: expect.stringContaining('Ana') })
    expect(rpcCalls).toHaveLength(0)
  })

  it('el borrador cambió de contenido (mismo id, otro digest): rechaza sin llamar la RPC', async () => {
    const existing = draftRow({
      definition: { ...OFFICE_CARD_TEMPLATE_V1, width: 960 },
    })
    const { supabase, rpcCalls } = fakeSupabase({
      rows: [PUBLISHED, existing],
      profiles: [{ id: 'ana-1', full_name: 'Ana' }],
    })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const staleDigest = await draftDigest({
      ...OFFICE_CARD_TEMPLATE_V1,
      width: 999,
    })
    const res = await saveCardTemplateDraft(
      'office',
      OFFICE_CARD_TEMPLATE_V1,
      PUBLISHED.id,
      undefined,
      undefined,
      { id: existing.id, digest: staleDigest },
    )

    expect(res).toEqual({
      error: expect.stringContaining('cambió desde que abriste esta pestaña'),
    })
    expect(rpcCalls).toHaveLength(0)
  })

  it('el borrador cambió, pero force:true guarda igual (pisa)', async () => {
    const existing = draftRow({
      definition: { ...OFFICE_CARD_TEMPLATE_V1, width: 960 },
    })
    const { supabase, rpcCalls } = fakeSupabase({
      rows: [PUBLISHED, existing],
    })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const res = await saveCardTemplateDraft(
      'office',
      OFFICE_CARD_TEMPLATE_V1,
      PUBLISHED.id,
      undefined,
      undefined,
      { id: 'otro-id-cualquiera', digest: 'lo-que-sea', force: true },
    )

    expect(res).toEqual({ ok: true, draftId: 'new-draft-id' })
    expect(rpcCalls).toHaveLength(1)
  })

  it('el borrador coincide exactamente: guarda sin conflicto', async () => {
    const existing = draftRow()
    const { supabase, rpcCalls } = fakeSupabase({ rows: [PUBLISHED, existing] })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const digest = await draftDigest(existing.definition)
    const res = await saveCardTemplateDraft(
      'office',
      OFFICE_CARD_TEMPLATE_V1,
      PUBLISHED.id,
      undefined,
      undefined,
      { id: existing.id, digest },
    )

    expect(res).toEqual({ ok: true, draftId: 'new-draft-id' })
    expect(rpcCalls).toHaveLength(1)
  })

  it('sin expectedDraft (llamador viejo): no chequea nada', async () => {
    const existing = draftRow({
      definition: { ...OFFICE_CARD_TEMPLATE_V1, width: 960 },
    })
    const { supabase, rpcCalls } = fakeSupabase({ rows: [PUBLISHED, existing] })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const res = await saveCardTemplateDraft(
      'office',
      OFFICE_CARD_TEMPLATE_V1,
      PUBLISHED.id,
    )

    expect(res).toEqual({ ok: true, draftId: 'new-draft-id' })
    expect(rpcCalls).toHaveLength(1)
  })
})

describe('loadCardTemplateVersionIntoDraft — expectedDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('otra pestaña ya cargó/guardó un borrador distinto: rechaza', async () => {
    const target = { ...PUBLISHED, id: 'archived-1', status: 'archived' }
    const existing = draftRow()
    const { supabase, rpcCalls } = fakeSupabase({
      rows: [PUBLISHED, target, existing],
    })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const res = await loadCardTemplateVersionIntoDraft(
      target.id,
      PUBLISHED.id,
      {
        id: null,
        digest: null,
      },
    )

    expect(res).toEqual({
      error: expect.stringContaining('cambió desde que abriste esta pestaña'),
    })
    expect(rpcCalls).toHaveLength(0)
  })
})

describe('discardCardTemplateDraft — expectedDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('el borrador ya no existe (otra pestaña lo publicó/descartó): rechaza sin llamar la RPC', async () => {
    const { supabase, rpcCalls } = fakeSupabase({ rows: [PUBLISHED] })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const res = await discardCardTemplateDraft(
      'draft-que-ya-no-esta',
      PUBLISHED.id,
      {
        id: 'draft-que-ya-no-esta',
        digest: 'algo',
      },
    )

    expect(res).toEqual({
      error: expect.stringContaining('ya no existe'),
    })
    expect(rpcCalls).toHaveLength(0)
  })

  it('coincide: descarta normalmente', async () => {
    const existing = draftRow()
    const { supabase, rpcCalls } = fakeSupabase({ rows: [PUBLISHED, existing] })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const digest = await draftDigest(existing.definition)
    const res = await discardCardTemplateDraft(existing.id, PUBLISHED.id, {
      id: existing.id,
      digest,
    })

    expect(res).toEqual({ ok: true })
    expect(rpcCalls).toHaveLength(1)
  })

  it('force:true descarta igual aunque la huella no coincida', async () => {
    const existing = draftRow()
    const { supabase, rpcCalls } = fakeSupabase({ rows: [PUBLISHED, existing] })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const res = await discardCardTemplateDraft(existing.id, PUBLISHED.id, {
      id: existing.id,
      digest: 'huella-vieja',
      force: true,
    })

    expect(res).toEqual({ ok: true })
    expect(rpcCalls).toHaveLength(1)
  })
})
