'use server'

import { cookies } from 'next/headers'
import { LIVE_COOKIE, LIVE_ON, LIVE_OFF } from '@/lib/layout/live-shared'

const ONE_YEAR = 60 * 60 * 24 * 365

// Escribe la cookie del Modo Live. Cualquier rol puede activarlo (sin validación
// de rol). No revalida: el cliente refresca con router.refresh() tras llamar.
export async function setLiveMode(on: boolean): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.set(LIVE_COOKIE, on ? LIVE_ON : LIVE_OFF, {
    path: '/',
    sameSite: 'lax',
    maxAge: ONE_YEAR,
  })
}
