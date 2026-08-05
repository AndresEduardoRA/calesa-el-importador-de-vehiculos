import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import { getRoleContext } from '@/features/auth/lib/roles'
import {
  PERSPECTIVE_COOKIE,
  type Perspective,
} from '@/lib/layout/perspective-shared'

/**
 * Perspectiva activa del usuario actual: el valor de la cookie clampeado a los
 * roles que el usuario **domina** (`my_role_context().is_selectable`, la regla
 * de dominancia de §4.5). Si la cookie es inválida o no existe, cae al rol real.
 *
 * El retículo hardcodeado `ALLOWED` que hacía este clampeo desapareció en la
 * Fase 3: con roles dinámicos no hay una cadena `advisor ⊂ admin ⊂ owner`, hay
 * un orden parcial por inclusión de permisos, y lo calcula la BD. Con el seed
 * vigente da exactamente las mismas opciones que antes.
 *
 * **Qué garantiza el clampeo y qué no.** Ya NO es lo que sostiene el invariante
 * de que la perspectiva no amplía permisos: eso lo garantiza la intersección en
 * SQL de `my_effective_permissions()` (§6.3). Pero sigue siendo load-bearing
 * para el resto de la app, donde ~20 páginas todavía comparan este `role`
 * contra `'admin'`/`'owner'` para decidir qué muestran — esas comparaciones
 * migran a claves de permiso en las Fases 4–7, hoy diferidas. Sin clampeo, una
 * cookie escrita a mano les mostraría controles de admin a un asesor.
 *
 * Server-only: usa `cookies()` de next/headers. Los Client Components que
 * necesiten estos datos los reciben por props desde un Server Component.
 *
 * `React.cache()`: una sola lectura de `my_role_context()` por request, aunque
 * la invoquen el layout y varias páginas.
 */
export const getPerspective = cache(async (): Promise<Perspective> => {
  const [profile, roles] = await Promise.all([
    getCurrentProfile(),
    getRoleContext(),
  ])
  const realRole: string = profile?.role ?? 'advisor'

  const allowed = roles
    .filter((r) => r.isSelectable)
    .map((r) => ({ key: r.key, name: r.name }))

  const cookieStore = await cookies()
  const raw = cookieStore.get(PERSPECTIVE_COOKIE)?.value
  const role = raw && allowed.some((a) => a.key === raw) ? raw : realRole

  return { role, realRole, allowed }
})
