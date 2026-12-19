import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { getSessionUser } from '@/lib/supabase/claims'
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
 * imagen acá no abre nada: nunca se evalúa. Por eso quedan solo cinco, y las
 * dos de archivo son justamente las que el matcher NO excluye —`.json` y `.js`
 * no están en su lista de extensiones—:
 *
 *   · `/auth/login`        la pantalla de acceso.
 *   · `/auth/callback`     el Route Handler que cierra el flujo de Supabase.
 *   · `/manifest.json`     lo pide el navegador sin cookies (PWA).
 *   · `/sw.js`             el service worker, ídem. En producción lo reescribe
 *                          `next.config.ts` a `/api/sw`.
 *   · `/api/push/webhook`  la única ruta de API exenta a propósito. La llama
 *                          `pg_net` (el webhook de Postgres tras un INSERT en
 *                          `notifications`), que no manda cookies de sesión —
 *                          por eso el gate la redirigía a `/auth/login` y el
 *                          webhook nunca corrió un solo día (ver
 *                          `docs/DECISIONES.md` › «Base, RLS y permisos»). No es una excepción
 *                          del mismo tipo que las cuatro de arriba: no la
 *                          pide el navegador, se autentica sola con el header
 *                          `x-push-secret` (comparado en tiempo constante en
 *                          `route.ts`), y esa ruta **falla cerrada** si falta
 *                          `PUSH_WEBHOOK_SECRET`. Ninguna otra ruta de API
 *                          entra a esta lista: las demás sí dependen de este
 *                          gate para exigir sesión.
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
  // El enlace del correo de invitación: lo abre quien todavía no tiene sesión (alta sólo por invitación).
  '/auth/invitacion',
  // «¿Olvidaste tu contraseña?» (parte 4b de `auth`): pedir el enlace, y la pantalla de contraseña nueva a la que llega el
  // enlace del correo. Quien las abre no tiene sesión (o no recuerda su contraseña).
  '/auth/recuperar',
  '/auth/restablecer',
  '/manifest.json',
  '/sw.js',
  '/api/push/webhook',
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

  // IMPORTANT: do not run code between createServerClient and getClaims().
  // `getClaims` verifica el JWT en local (JWKS cacheado) y, si el token está
  // por vencer, lo refresca por debajo: las cookies nuevas salen por `setAll`.
  // Un error —incluida la red— se lee como «sin usuario», igual que antes.
  const user = await getSessionUser(supabase)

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
