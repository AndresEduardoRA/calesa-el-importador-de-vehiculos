import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient as mockedCreateClient } from '@/lib/supabase/server'
import { getCardTemplateUsage } from './card-template-usage'

/**
 * `getCardTemplateUsage` sólo arma dos `count: 'exact'` + `limit(0)` —lo que
 * cambia entre "publicada v1" y "publicada vN" es el filtro—, así que un
 * cliente falso mínimo alcanza: sin RLS ni docker, el candado real de la
 * papelera es la RESTRICTIVE policy de Postgres (`quotes: fuera de la
 * papelera`), que este archivo no reimplementa (usa `createClient`, nunca
 * `createAdminClient` — .claude/rules/datos.md, "capa de datos").
 */

interface Row {
  import_source: string
  card_template_version_id: string | null
}

function fakeSupabase(rows: Row[]) {
  const from = vi.fn((table: string) => {
    if (table !== 'quotes') {
      throw new Error(`unexpected table ${table}`)
    }
    return {
      select: vi.fn(() => {
        const filters: Array<(r: Row) => boolean> = []
        const builder = {
          eq(col: string, val: unknown) {
            filters.push(
              (r) => (r as unknown as Record<string, unknown>)[col] === val,
            )
            return builder
          },
          or(expr: string) {
            // Reproduce el formato PostgREST que arma la función:
            // "card_template_version_id.eq.<id>,card_template_version_id.is.null"
            const [eqPart = '', isPart] = expr.split(',')
            const eqId = eqPart.split('.eq.')[1]
            filters.push(
              (r) =>
                r.card_template_version_id === eqId ||
                (isPart === 'card_template_version_id.is.null' &&
                  r.card_template_version_id === null),
            )
            return builder
          },
          limit() {
            // `.limit(0)` no cambia el conteo: PostgREST lo saca del `Content-Range`.
            return builder
          },
          then(resolve: (v: { count: number; error: null }) => unknown) {
            const count = rows.filter((r) => filters.every((f) => f(r))).length
            return resolve({ count, error: null })
          },
        }
        return builder
      }),
    }
  })
  return { from }
}

const ROWS: Row[] = [
  { import_source: 'usa', card_template_version_id: 'v2' },
  { import_source: 'usa', card_template_version_id: null },
  { import_source: 'usa', card_template_version_id: null },
  { import_source: 'china', card_template_version_id: null },
  { import_source: 'china', card_template_version_id: 'v1' },
  { import_source: 'office', card_template_version_id: 'old' },
]

describe('getCardTemplateUsage', () => {
  it('publicada v1: las de version nulo cuentan como clavadas a ella', async () => {
    vi.mocked(mockedCreateClient).mockResolvedValue(fakeSupabase(ROWS) as never)
    const usage = await getCardTemplateUsage('china', {
      id: 'v1',
      version: 1,
    })
    expect(usage).toEqual({ total: 2, onPublished: 2 })
  })

  it('publicada vN (N>1): las de version nulo NO cuentan', async () => {
    vi.mocked(mockedCreateClient).mockResolvedValue(fakeSupabase(ROWS) as never)
    const usage = await getCardTemplateUsage('usa', { id: 'v2', version: 2 })
    expect(usage).toEqual({ total: 3, onPublished: 1 })
  })

  it('ninguna cotización clavada a la publicada: onPublished en cero', async () => {
    vi.mocked(mockedCreateClient).mockResolvedValue(fakeSupabase(ROWS) as never)
    const usage = await getCardTemplateUsage('office', {
      id: 'current',
      version: 2,
    })
    expect(usage).toEqual({ total: 1, onPublished: 0 })
  })

  it('origen sin ninguna cotización: los dos en cero', async () => {
    vi.mocked(mockedCreateClient).mockResolvedValue(fakeSupabase([]) as never)
    const usage = await getCardTemplateUsage('usa', { id: 'v1', version: 1 })
    expect(usage).toEqual({ total: 0, onPublished: 0 })
  })
})
