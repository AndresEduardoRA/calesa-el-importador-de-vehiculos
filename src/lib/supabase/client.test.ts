import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Espía sobre el `createBrowserClient` real: se ve con qué opciones lo llama `createClient` y, además, el
// cliente que sale es el de verdad (con su `auth` de auth-js).
vi.mock('@supabase/ssr', async (importOriginal) => {
  const actual = await importOriginal<{
    createBrowserClient: typeof createBrowserClient
  }>()
  return {
    ...actual,
    createBrowserClient: vi.fn(actual.createBrowserClient),
  }
})

import { createBrowserClient } from '@supabase/ssr'
import { createClient } from './client'

// Un candado de auth retenido por otra pestaña se roba a los 5 s sólo si `lockAcquireTimeout` llega a auth-js
// con un número: supabase-js 2.106.1 reenvía `undefined` cuando nadie lo pasa y eso pisa su default de 5000.
// Si se sube a supabase-js ≥2.107 (sin `navigator.locks`) esta opción y este test sobran
// (.claude/rules/e2e.md › «Dos esperas conocidas»). La prueba de punta a punta es `e2e/auth-candado.spec.ts`.
describe('createClient (navegador) — candado de auth', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54341')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test')
    vi.mocked(createBrowserClient).mockClear()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('crea el cliente con lockAcquireTimeout 5000', () => {
    createClient()

    expect(createBrowserClient).toHaveBeenCalledTimes(1)
    const options = vi.mocked(createBrowserClient).mock.calls[0]?.[2]
    expect(options?.auth?.lockAcquireTimeout).toBe(5000)
  })

  it('el valor llega al cliente de auth y no queda en undefined', () => {
    const client = createClient()

    // Único dato interno de auth-js que se lee: el campo donde `GoTrueClient` guarda la opción ya mezclada con
    // sus defaults (la mezcla donde `undefined` pisaba el 5000).
    const { lockAcquireTimeout } = client.auth as unknown as {
      lockAcquireTimeout?: number
    }
    expect(lockAcquireTimeout).toBe(5000)
  })
})
