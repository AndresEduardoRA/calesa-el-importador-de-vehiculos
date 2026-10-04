import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { setFlowRule } from './flow-settings-actions'

function rpc(result: { error: { code?: string; message: string } | null }) {
  const fn = vi.fn(() => Promise.resolve({ data: null, ...result }))
  vi.mocked(createClient).mockResolvedValue({
    rpc: fn,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return fn
}

describe('setFlowRule', () => {
  beforeEach(() => vi.clearAllMocks())

  it('llama a set_flow_rule con el updated_at leído, y revalida la pantalla y el layout', async () => {
    const fn = rpc({ error: null })
    const res = await setFlowRule(
      'usa',
      'stale_alert',
      false,
      '2026-10-03T00:00:00Z',
    )
    expect(res).toEqual({ ok: true })
    expect(fn).toHaveBeenCalledWith('set_flow_rule', {
      p_flow: 'usa',
      p_rule: 'stale_alert',
      p_enabled: false,
      p_expected_updated_at: '2026-10-03T00:00:00Z',
    })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/flujos')
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('sin fila todavía (updated_at nulo) no manda el control de edición', async () => {
    const fn = rpc({ error: null })
    await setFlowRule('usa', 'client_portal', true, null)
    expect(fn).toHaveBeenCalledWith('set_flow_rule', {
      p_flow: 'usa',
      p_rule: 'client_portal',
      p_enabled: true,
    })
  })

  it('el mensaje de la base llega tal cual, sin revalidar', async () => {
    rpc({
      error: {
        code: '23514',
        message:
          'Desmarcá «En patio» antes de apagar la vitrina del sitio de USA.',
      },
    })
    const res = await setFlowRule('usa', 'public_showcase', false)
    expect(res).toEqual({
      error: 'Desmarcá «En patio» antes de apagar la vitrina del sitio de USA.',
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('PT409 se marca como conflicto para ofrecer «Recargar»', async () => {
    rpc({ error: { code: 'PT409', message: 'cambió en otra pestaña' } })
    const res = await setFlowRule('usa', 'stale_alert', true)
    expect(res).toEqual({ error: 'cambió en otra pestaña', conflict: true })
  })
})
