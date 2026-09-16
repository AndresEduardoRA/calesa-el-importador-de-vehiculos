'use server'

import { cookies } from 'next/headers'
import { PORTS_COUNTRY_COOKIE } from '@/features/configuracion/lib/ports-default-shared'

const ONE_YEAR = 60 * 60 * 24 * 365

/**
 * Preferencia personal de país en Configuración › Puertos — calco de
 * `setPerspective()` (`lib/layout/perspective-actions.ts`). A diferencia de
 * esa, no hay una lista fija contra la cual validar el valor (`ports.country`
 * es texto libre): el fallback de "país sin puertos" se resuelve al leerla,
 * en el Server Component de la pantalla, no acá.
 *
 * `country: null` borra la preferencia (vuelve a la capa global).
 */
export async function setPortsDefaultCountry(
  country: string | null,
): Promise<void> {
  const cookieStore = await cookies()
  if (country == null) {
    cookieStore.delete(PORTS_COUNTRY_COOKIE)
    return
  }
  cookieStore.set(PORTS_COUNTRY_COOKIE, country, {
    path: '/',
    sameSite: 'lax',
    maxAge: ONE_YEAR,
  })
}
