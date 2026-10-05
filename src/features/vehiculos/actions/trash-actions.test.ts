import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import type {
  TrashPreview,
  TrashPreviewRoot,
} from '@/features/vehiculos/lib/trash'
import { previewTrash } from './trash-actions'

/**
 * `previewTrash` = `trash_preview` (la fuente de verdad de bloqueos y advertencias, y su
 * `fingerprint`) + H10: por vehículo USA, las esperas de Repuestos que se apagarían, de una
 * llamada aparte (`vehicle_trash_wait_preview`) que es sólo información: si falla, la vista
 * previa sigue igual.
 */

function root(over: Partial<TrashPreviewRoot> = {}): TrashPreviewRoot {
  return {
    origin: 'usa',
    id: 'v1',
    exists: true,
    allowed: true,
    blockers: [],
    warnings: [],
    quotes: [],
    links: [],
    ...over,
  }
}

function previewOf(roots: TrashPreviewRoot[]): TrashPreview {
  return { roots, fingerprint: 'fp-1' }
}

interface Rpc {
  name: string
  args: unknown
}

function fakeSupabase(
  preview: TrashPreview,
  waits: {
    rows?: {
      vehicle_id: string
      state_name: string
      wait_state_name: string
      items: number
    }[]
    error?: string
    throws?: boolean
  } = {},
) {
  const calls: Rpc[] = []
  const rpc = vi.fn(async (name: string, args: unknown) => {
    calls.push({ name, args })
    if (name === 'trash_preview') {
      return { data: preview, error: null }
    }
    if (waits.throws) {
      throw new Error('network down')
    }
    if (waits.error) {
      return { data: null, error: { message: waits.error } }
    }
    return { data: waits.rows ?? [], error: null }
  })
  return { client: { rpc }, calls }
}

describe('previewTrash — las esperas de Repuestos que se apagan (H10)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  it('completa waitLifts en el root USA que tiene repuestos esperándolo, y en ningún otro', async () => {
    const preview = previewOf([
      root({ id: 'v1' }),
      root({ id: 'v2' }),
      root({ origin: 'oficina', id: 'o1' }),
    ])
    const fake = fakeSupabase(preview, {
      rows: [
        {
          vehicle_id: 'v1',
          state_name: 'Instalación',
          wait_state_name: 'Entregado',
          items: 2,
        },
        {
          vehicle_id: 'v1',
          state_name: 'Pedido',
          wait_state_name: 'En patio',
          items: 1,
        },
      ],
    })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const res = await previewTrash([
      { origin: 'usa', id: 'v1' },
      { origin: 'usa', id: 'v2' },
      { origin: 'oficina', id: 'o1' },
    ])

    expect('ok' in res).toBe(true)
    if (!('ok' in res)) {
      return
    }
    const [r1, r2, r3] = res.data.roots
    expect(r1?.waitLifts).toEqual([
      { stateName: 'Instalación', waitStateName: 'Entregado', items: 2 },
      { stateName: 'Pedido', waitStateName: 'En patio', items: 1 },
    ])
    // Sin filas para v2 y un root Oficina: el campo queda ausente (no un array vacío).
    expect(r2).not.toHaveProperty('waitLifts')
    expect(r3).not.toHaveProperty('waitLifts')
    // El fingerprint y el resto del preview no cambian.
    expect(res.data.fingerprint).toBe('fp-1')
  })

  it('una sola llamada a vehicle_trash_wait_preview, acotada a los ids USA que existen y se pueden mandar', async () => {
    const preview = previewOf([
      root({ id: 'v1' }),
      root({ id: 'v-bloqueado', allowed: false }),
      root({ id: 'v-fantasma', exists: false }),
      root({ origin: 'china', id: 'c1' }),
      root({ id: 'v3' }),
    ])
    const fake = fakeSupabase(preview)
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    await previewTrash([{ origin: 'usa', id: 'v1' }])

    const waitCalls = fake.calls.filter(
      (c) => c.name === 'vehicle_trash_wait_preview',
    )
    expect(waitCalls).toHaveLength(1)
    expect(waitCalls[0]?.args).toEqual({ p_vehicle_ids: ['v1', 'v3'] })
  })

  it('sin roots USA aplicables no hace la segunda llamada y devuelve la vista previa tal cual', async () => {
    const preview = previewOf([
      root({ origin: 'oficina', id: 'o1' }),
      root({ id: 'v-bloqueado', allowed: false }),
    ])
    const fake = fakeSupabase(preview)
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const res = await previewTrash([{ origin: 'oficina', id: 'o1' }])

    expect(fake.calls.map((c) => c.name)).toEqual(['trash_preview'])
    expect(res).toEqual({ ok: true, data: preview })
  })

  it('sin esperas que apagar (o sin parts.project.read: la RPC devuelve vacío) la vista previa queda idéntica', async () => {
    const preview = previewOf([root({ id: 'v1' })])
    const fake = fakeSupabase(preview, { rows: [] })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const res = await previewTrash([{ origin: 'usa', id: 'v1' }])

    expect(res).toEqual({ ok: true, data: preview })
    expect('ok' in res && res.data.roots[0]).not.toHaveProperty('waitLifts')
  })

  it('si vehicle_trash_wait_preview devuelve error, NO rompe la vista previa y waitLifts queda ausente', async () => {
    const preview = previewOf([root({ id: 'v1' })])
    const fake = fakeSupabase(preview, { error: 'permission denied' })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const res = await previewTrash([{ origin: 'usa', id: 'v1' }])

    expect(res).toEqual({ ok: true, data: preview })
    expect('ok' in res && res.data.roots[0]).not.toHaveProperty('waitLifts')
  })

  it('si vehicle_trash_wait_preview lanza (red caída), tampoco rompe la vista previa', async () => {
    const preview = previewOf([root({ id: 'v1' })])
    const fake = fakeSupabase(preview, { throws: true })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const res = await previewTrash([{ origin: 'usa', id: 'v1' }])

    expect(res).toEqual({ ok: true, data: preview })
  })

  it('un error de trash_preview sigue siendo el error de la action y no llama a la segunda RPC', async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { message: 'no autorizado' },
    }))
    vi.mocked(createClient).mockResolvedValue({ rpc } as never)

    const res = await previewTrash([{ origin: 'usa', id: 'v1' }])

    expect(res).toEqual({ error: 'no autorizado' })
    expect(rpc).toHaveBeenCalledTimes(1)
  })
})
