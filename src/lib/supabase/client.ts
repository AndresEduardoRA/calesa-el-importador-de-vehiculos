'use client'

import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '@/types/database'

/** Browser Supabase client. Safe to use in Client Components. */
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        // supabase-js 2.106.1 reenvía `lockAcquireTimeout: undefined` y pisa el
        // 5000 por defecto de auth-js: sin temporizador, un candado de auth
        // retenido por otra pestaña deja la app sin cargar para siempre. Con
        // 5000 se roba a los 5 s (.claude/rules/e2e.md › «Dos esperas conocidas»).
        // Quitar al subir a supabase-js ≥2.107 (sin `navigator.locks`).
        lockAcquireTimeout: 5000,
      },
    },
  )
}
