import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

/**
 * Identidad de quien hace la request, **verificada en local**.
 *
 * `auth.getUser()` hace un GET a `/auth/v1/user` en cada llamada, para saber
 * algo que ya viaja firmado en el JWT. `auth.getClaims()` verifica la firma
 * contra el JWKS (cacheado en memoria por auth-js) y devuelve los claims sin
 * pasar por la red. Mismo nivel de confianza para «quién es»: PostgREST ya
 * confía en ese mismo JWT para `auth.uid()` en cada consulta.
 *
 * Lo que `getClaims` **no** da es el registro vivo de Auth (email, metadata,
 * baneo): para eso se sigue usando `getUser()`. Un usuario cuya sesión se
 * revocó en Auth sigue siendo reconocido hasta que expire su JWT; el bloqueo
 * de este sistema no depende de eso sino de `profiles.is_blocked`, que
 * `requireProfile()` lee en cada request.
 *
 * Si el proyecto firma con HS256 (la base local), `getClaims` cae solo a
 * `getUser()` para validar: es esperado, no es un error.
 */

type ClaimsClient = Pick<SupabaseClient<Database>, 'auth'>

export interface SessionUser {
  id: string
}

export interface SessionUserFailure {
  message: string
  code?: string | undefined
  status: number
}

/** Misma forma que `SupabaseReadResult`, para pasarlo a `readWithRetry`. */
export interface SessionUserRead {
  data: SessionUser | null
  error: SessionUserFailure | null
  status: number
}

/**
 * Lee la identidad sin ocultar el error. `data: null` con `error: null` es
 * «sin sesión»; con `error`, el `status` distingue un 4xx de auth (sin sesión,
 * JWT inválido) de un fallo transitorio (`0` = red, 5xx = el JWKS no llegó).
 */
export async function readSessionUser(
  supabase: ClaimsClient,
): Promise<SessionUserRead> {
  try {
    const { data, error } = await supabase.auth.getClaims()
    if (error) {
      const status = error.status ?? 0
      return {
        data: null,
        error: { message: error.message, code: error.code, status },
        status,
      }
    }
    const sub = data?.claims.sub
    return {
      data: sub ? { id: sub } : null,
      error: null,
      status: 200,
    }
  } catch (e) {
    // auth-js sólo deja escapar lo que no es un `AuthError`: un `exp` ya
    // vencido o una clave del JWKS que no se puede importar. Ambos son un JWT
    // inservible, no un fallo de red: se lee como «sin sesión», con registro.
    const message = e instanceof Error ? e.message : String(e)
    console.error('[supabase-auth] getClaims lanzó', message)
    return {
      data: null,
      error: { message, code: 'invalid_jwt', status: 401 },
      status: 401,
    }
  }
}

/**
 * Para actions y rutas que sólo necesitan saber **quién es**: devuelve
 * `{ id }` o `null`. Cualquier error se lee como «sin usuario», igual que hacía
 * `const { data: { user } } = await supabase.auth.getUser()`.
 */
export async function getSessionUser(
  supabase: ClaimsClient,
): Promise<SessionUser | null> {
  const { data } = await readSessionUser(supabase)
  return data
}
