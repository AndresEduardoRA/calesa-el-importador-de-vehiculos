import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import { deleteWebArticle } from './web-articles-actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

const OWN_BUCKET_URL =
  'https://proyecto.supabase.co/storage/v1/object/public/web-articles/abc123.webp'

/**
 * Arma un supabase falso para `deleteWebArticle`:
 * - `profiles` resuelve `checkAdminOrOwner()` (vía `getCurrentProfile`).
 * - `web_articles` sirve tres formas de consulta distintas sobre la misma
 *   tabla: la lectura previa al DELETE (`select().eq().maybeSingle()`), el
 *   DELETE en sí (`delete().eq()`), y el conteo de refcount del cleanup
 *   (`select('id', {count,head}).or(filter)`).
 * - `storage.from(bucket).remove(paths)` registra qué se borró de verdad.
 */
function fakeSupabaseForDelete(opts: {
  coverUrl: string | null
  bodyHtml: string | null
  countByFilter: (filter: string) => number
}) {
  const removedPaths: string[] = []
  const orFilters: string[] = []

  const from = vi.fn((table: string) => {
    if (table === 'profiles') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({
              data: {
                id: 'user-1',
                role: 'admin',
                is_blocked: false,
              },
              error: null,
            }),
          })),
        })),
      }
    }
    if (table === 'web_articles') {
      return {
        select: vi.fn(
          (_cols: string, options?: { count?: string; head?: boolean }) => {
            if (options?.count) {
              const counting = {
                limit: () => counting,
                or: vi.fn((filter: string) => {
                  orFilters.push(filter)
                  return Promise.resolve({ count: opts.countByFilter(filter) })
                }),
              }
              return counting
            }
            return {
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { cover_url: opts.coverUrl, body_html: opts.bodyHtml },
                  error: null,
                }),
              })),
            }
          },
        ),
        delete: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ error: null }),
        })),
      }
    }
    throw new Error(`unexpected table ${table}`)
  })

  const removeMock = vi.fn((paths: string[]) => {
    removedPaths.push(...paths)
    return Promise.resolve({ data: null, error: null })
  })

  const supabase = {
    auth: {
      getClaims: vi.fn().mockResolvedValue({
        data: { claims: { sub: 'user-1' } },
        error: null,
      }),
    },
    from,
    storage: { from: vi.fn(() => ({ remove: removeMock })) },
  } as unknown as FakeSupabase

  return { supabase, removedPaths, orFilters }
}

describe('deleteWebArticle — refcount de huérfanos cuenta cover_url Y body_html', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('NO borra un objeto que era portada de esta guía pero sigue en el body_html de otra', async () => {
    const { supabase, removedPaths } = fakeSupabaseForDelete({
      coverUrl: OWN_BUCKET_URL,
      bodyHtml: null,
      // Otra fila todavía referencia el mismo objeto desde su cuerpo.
      countByFilter: () => 1,
    })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const result = await deleteWebArticle('article-1')

    expect(result).toEqual({ ok: true })
    expect(removedPaths).toEqual([])
  })

  it('borra un objeto realmente huérfano (ninguna fila lo referencia más)', async () => {
    const { supabase, removedPaths } = fakeSupabaseForDelete({
      coverUrl: OWN_BUCKET_URL,
      bodyHtml: null,
      countByFilter: () => 0,
    })
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const result = await deleteWebArticle('article-1')

    expect(result).toEqual({ ok: true })
    expect(removedPaths).toEqual(['abc123.webp'])
  })
})
