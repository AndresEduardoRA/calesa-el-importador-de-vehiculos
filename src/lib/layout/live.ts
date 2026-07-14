import 'server-only'
import { cookies } from 'next/headers'
import { LIVE_COOKIE, LIVE_ON } from '@/lib/layout/live-shared'

// Lee el Modo Live desde la cookie (patrón análogo a getPerspective()).
// Booleano puro: no depende del perfil ni necesita cache().
export async function getLiveMode(): Promise<boolean> {
  const cookieStore = await cookies()
  return cookieStore.get(LIVE_COOKIE)?.value === LIVE_ON
}
