import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { sanitizeReturnTo } from '@/lib/return-to'
import { callbackFailureParam } from '@/features/auth/lib/login-errors'

/**
 * Vuelta de OAuth (Google). Alta sólo por invitación: con `enable_signup = false`, un correo que nadie invitó vuelve acá con
 * `?error=access_denied&error_code=signup_disabled` y NO se crea nada; se manda a `/auth/login?error=no-invitado`.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const failure = (param: string) =>
    NextResponse.redirect(`${origin}/auth/login?error=${param}`)

  // GoTrue redirige con el error en la query cuando rechaza el ingreso (alta cerrada, usuario bloqueado…).
  if (searchParams.get('error') || searchParams.get('error_code')) {
    return failure(
      callbackFailureParam({
        error: searchParams.get('error'),
        error_code: searchParams.get('error_code'),
        error_description: searchParams.get('error_description'),
      }),
    )
  }

  if (!code) {
    return failure('auth')
  }

  // `next` viene de la URL: sólo rutas internas (deja pasar `//host` un `startsWith('/')` a secas).
  const safeNext = sanitizeReturnTo(searchParams.get('next')) ?? '/dashboard'

  const supabase = await createClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)

  if (error) {
    return failure(
      callbackFailureParam({
        error_code: error.code,
        error_description: error.message,
      }),
    )
  }

  return NextResponse.redirect(`${origin}${safeNext}`)
}
