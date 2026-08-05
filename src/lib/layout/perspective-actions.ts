'use server'

import { cookies } from 'next/headers'
import { getRoleContext } from '@/features/auth/lib/roles'
import { PERSPECTIVE_COOKIE } from './perspective-shared'

const ONE_YEAR = 60 * 60 * 24 * 365

/**
 * Escribe la cookie de perspectiva. Valida contra los roles que el usuario
 * domina (`my_role_context().is_selectable`); ignora valores no permitidos.
 * La cookie solo puede escribirse desde una Server Action / Route Handler, por
 * eso vive aquí (archivo "use server") y no en perspective.ts.
 *
 * Esta validación es la primera línea, no la garantía: aunque se escribiera un
 * rol arbitrario, `my_effective_permissions()` intersecta en SQL y el peor caso
 * es quedarse sin permisos (§6.3). Sigue haciendo falta porque el resto de la
 * app compara este valor contra 'admin'/'owner' hasta las Fases 4–7.
 */
export async function setPerspective(roleKey: string): Promise<void> {
  const roles = await getRoleContext()
  if (!roles.some((r) => r.key === roleKey && r.isSelectable)) {
    return
  }

  const cookieStore = await cookies()
  cookieStore.set(PERSPECTIVE_COOKIE, roleKey, {
    path: '/',
    sameSite: 'lax',
    maxAge: ONE_YEAR,
  })
}
