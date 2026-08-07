import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { Database } from '@/types/database'

/**
 * Rutas que NO exigen sesión: si no hay usuario, el gate de abajo las deja
 * pasar en vez de redirigir a `/auth/login`. `/` va aparte, con su propia
 * condición.
 *
 * **Esta lista solo gobierna lo que llega hasta acá.** El `matcher` de
 * `proxy.ts` decide antes qué requests ejecutan este archivo, y excluye por
 * extensión todo `.svg|.png|.jpg|.jpeg|.gif|.webp`, además de `_next/static`,
 * `_next/image`, `favicon.ico`, `sitemap.xml` y `robots.txt`. Una entrada de
 * imagen acá no abre nada: nunca se evalúa. Por eso quedan solo cuatro, y las
 * dos de archivo son justamente las que el matcher NO excluye —`.json` y `.js`
 * no están en su lista de extensiones—:
 *
 *   · `/auth/login`     la pantalla de acceso.
 *   · `/auth/callback`  el Route Handler que cierra el flujo de Supabase.
 *   · `/manifest.json`  lo pide el navegador sin cookies (PWA).
 *   · `/sw.js`          el service worker, ídem. En producción lo reescribe
 *                       `next.config.ts` a `/api/sw`.
 *
 * Solo debe entrar acá lo que existe. `/auth/panel`, `/inventario`, `/asesores`
 * y `/u` se quitaron porque sus páginas se borraron en `c74af7b`: una entrada
 * que no corresponde a ninguna ruta no abre nada, pero hace creer que hay una
 * superficie pública que ya no existe. Por el mismo motivo se quitaron las 7
 * entradas de imagen: además de inalcanzables por el matcher, cinco apuntaban
 * a rutas inexistentes —`/404.svg`, `/404-dark.svg`, `/hero.jpg`,
 * `/logo-text.png` y `/logo-text-dark.png` viven bajo `/img/`— y las otras dos
 * (`/icon-192.png`, `/icon-512.png`) se sirven estáticas sin pasar por acá.
 *
 * ⚠ Si alguna vez el `matcher` de `proxy.ts` deja de excluir imágenes, hay que
 * volver a esta lista antes de que un ícono empiece a redirigir al login.
 */
const PUBLIC_PATHS = [
  '/auth/login',
  '/auth/callback',
  '/manifest.json',
  '/sw.js',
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
