import { cookies } from 'next/headers'
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import type { Database } from '@/types/database'

/**
 * Server Supabase client for Server Components, Route Handlers and
 * Server Actions. Reads/writes the auth cookies via next/headers.
 */
export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(
          cookiesToSet: {
            name: string
            value: string
            options?: CookieOptions
          }[],
        ) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              options
                ? cookieStore.set(name, value, options)
                : cookieStore.set(name, value),
            )
          } catch {
            // Called from a Server Component — safe to ignore because the
            // middleware refreshes the session cookie on every request.
          }
        },
      },
    },
  )
}
