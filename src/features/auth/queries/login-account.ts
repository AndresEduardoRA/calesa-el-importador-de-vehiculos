import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'

/**
 * ¿Hay una cuenta con ese correo? Sólo la usa «¿Olvidaste tu contraseña?» (parte 4b de `auth`) para decidir **si se manda el
 * correo**; lo que ve quien pregunta no depende de la respuesta (ver `actions/request-recovery.ts`).
 *
 * «Cuenta» = una fila de `profiles` (se crea al aceptar la invitación, o la siembra el seed). Eso deja fuera, a propósito:
 *   · un correo que nunca existió;
 *   · una **invitación pendiente** (usuario de Auth sin confirmar y sin perfil): medido en el stack local, `/recover` le manda un
 *     correo de confirmación igual, y eso no es lo que pidió;
 *   · una **invitación revocada** (el usuario de Auth se borró).
 * Un **bloqueado** sí tiene perfil: recupera, entra y cae en `/bloqueado` (el bloqueo no es un ban de Auth).
 *
 * Cliente de servicio: `profiles` se lee por RLS sólo estando autenticado y acá no hay sesión. `profiles.email` es UNIQUE
 * (`profiles_email_key`): una búsqueda por igualdad sobre su índice, como mucho una fila, sin truncar nada.
 *
 * Devuelve `null` si no pudo leer: quien llama lo registra y NO lo toma por «no hay cuenta» (ni lo cuenta como que sí).
 */
export async function profileExistsByEmail(
  email: string,
): Promise<boolean | null> {
  const { data, error } = await createAdminClient()
    .from('profiles')
    .select('id')
    .eq('email', email)
    .maybeSingle()
  if (error) {
    console.error('No se pudo buscar la cuenta para recuperar la contraseña', {
      code: error.code,
    })
    return null
  }
  return data != null
}
