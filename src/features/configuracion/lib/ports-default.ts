import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { PORTS_COUNTRY_COOKIE } from '@/features/configuracion/lib/ports-default-shared'

/** Lee la preferencia personal — `cache()` para que `page.tsx` y quien la
 * necesite más abajo en el mismo request no paguen dos lecturas de cookies. */
export const getPersonalDefaultCountry = cache(
  async (): Promise<string | null> => {
    const cookieStore = await cookies()
    return cookieStore.get(PORTS_COUNTRY_COOKIE)?.value ?? null
  },
)
