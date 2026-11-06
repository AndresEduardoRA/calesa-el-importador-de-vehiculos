import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

/**
 * Cliente de Supabase **sin sesión y sin cookies**, con la llave publicable (la misma de los clientes `server`/`client`).
 * Sólo para llamadas de Auth que no deben tocar la sesión de nadie ni dejar un code-verifier de PKCE:
 *
 *   · mandar el correo de recuperación (`resetPasswordForEmail`), que corre fuera de la respuesta (`after()`);
 *   · comprobar la contraseña actual en /perfil (`signInWithPassword`): con el cliente `server` esa llamada reemplazaría las
 *     cookies de la sesión real. La sesión que crea se cierra a continuación con `signOut({ scope: 'local' })`.
 *
 * `flowType: 'implicit'`: no manda `code_challenge`, así que el enlace del correo no depende de ninguna cookie (el de la
 * plantilla lleva `token_hash` y se verifica con `verifyOtp`, desde cualquier navegador). No sirve para nada que lea o escriba
 * la sesión del usuario: eso es `@/lib/supabase/server`.
 */
export function createEphemeralClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) {
    throw new Error('Missing Supabase env vars')
  }
  return createClient<Database>(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
      flowType: 'implicit',
    },
  })
}
