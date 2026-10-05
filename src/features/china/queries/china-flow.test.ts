import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
// `cache` sólo existe en el build de servidor de React: acá es la identidad.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T>(fn: T) => fn,
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { getChinaStates } from './china-flow'

/**
 * H9 (docs/auditoria-coherencia.md): la ficha y la hoja de contenedores anticipan el rechazo de la
 * base leyendo la marca `china_unit_states.allows_container_assignment` de la CONFIGURACIÓN. La
 * piden en la MISMA lectura de fases que ya se hacía (`getChinaStates()`): ninguna consulta de más.
 */

function fakeSupabase(rows: unknown[]) {
  const selects: { table: string; columns: string }[] = []
  const from = vi.fn((table: string) => ({
    select: (columns: string) => {
      selects.push({ table, columns })
      const builder = {
        order: () => builder,
        then: (resolve: (v: unknown) => unknown) =>
          resolve({ data: rows, error: null, status: 200 }),
      }
      return builder
    },
  }))
  return { client: { from }, selects }
}

describe('getChinaStates — la marca de la fase (H9)', () => {
  beforeEach(() => vi.mocked(createClient).mockReset())

  it('pide la marca en la MISMA lectura que el resto de la fase: una sola consulta a china_unit_states', async () => {
    const fake = fakeSupabase([])
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    await getChinaStates()

    expect(fake.selects).toHaveLength(1)
    expect(fake.selects[0]?.table).toBe('china_unit_states')
    expect(fake.selects[0]?.columns).toContain('allows_container_assignment')
    expect(fake.selects[0]?.columns).toContain('name')
    expect(fake.selects[0]?.columns).toContain('is_final')
  })

  it('la lleva a cada fase como `allowsContainerAssignment`, apagada o encendida', async () => {
    const row = (id: string, allows: boolean) => ({
      id,
      name: id,
      color: '#888888',
      is_initial: false,
      is_final: false,
      is_active: true,
      sort_order: 1,
      allows_container_assignment: allows,
    })
    const fake = fakeSupabase([row('Pagado', false), row('Embarcado', true)])
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const states = await getChinaStates()

    expect(states.map((s) => [s.name, s.allowsContainerAssignment])).toEqual([
      ['Pagado', false],
      ['Embarcado', true],
    ])
  })
})
