import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { Database } from '@/types/database'

/**
 * Rutas que NO exigen sesión: si no hay usuario, el gate de abajo las deja
 * pasar en vez de redirigir a `/auth/login`. `/` va aparte, con su propia
 * condición.
 *
 * Solo debe entrar acá lo que existe. `/auth/panel`, `/inventario`, `/asesores`
 * y `/u` se quitaron porque sus páginas se borraron en `c74af7b`: una entrada
 * que no corresponde a ninguna ruta no abre nada, pero hace creer que hay una
 * superficie pública que ya no existe.
 */
const PUBLIC_PATHS = [
  '/auth/login',
  '/auth/callback',
  '/manifest.json',
  '/sw.js',
  '/icon-192.png',
  '/icon-512.png',
  '/404.svg',
  '/404-dark.svg',
  '/hero.jpg',
  '/logo-text-dark.png',
  '/logo-text.png',
]

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(
          cookiesToSet: {
            name: string
            value: string
            options?: CookieOptions
          }[],
        ) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          )
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            options
              ? response.cookies.set(name, value, options)
              : response.cookies.set(name, value),
          )
        },
      },
    },
  )

  // IMPORTANT: do not run code between createServerClient and getUser().
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl
  const isPublic = PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  )

  if (!user && !isPublic && pathname !== '/') {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/login'
    url.searchParams.set('next', pathname)
    return NextResponse.redirect(url)
  }

  if (user && pathname.startsWith('/auth/login')) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  return response
}
