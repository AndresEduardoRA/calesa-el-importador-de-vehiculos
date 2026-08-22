'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'

/**
 * El `?returnTo=` de la URL actual, ya validado. `null` cuando no viene o
 * cuando apunta fuera del sitio.
 *
 * Lo usan los hooks de guardado del cotizador: `router.push(returnTo ?? destinoPorDefecto)`.
 * El fallback es lo que mantiene intacto el comportamiento de los puntos de
 * entrada que no mandan contexto (sidebar, topbar, listado).
 */
export function useReturnTo(): string | null {
  const searchParams = useSearchParams()
  return sanitizeReturnTo(searchParams.get(RETURN_TO_PARAM))
}

/**
 * La URL de la pantalla actual (path + query), para anotarla como `returnTo`
 * en un enlace que se va a otra pantalla.
 *
 * Se lee en el render, no en el click, así que refleja el estado de la URL tal
 * como está: el tab abierto, el drawer, los filtros y la página del listado —
 * todo eso vive en la query (nuqs) y vuelve tal cual.
 *
 * Se descarta un `returnTo` heredado: si la pantalla actual ya venía con uno,
 * encadenarlos haría crecer la URL sin límite en cada salto.
 */
export function useCurrentReturnTo(): string {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const params = new URLSearchParams(searchParams.toString())
  params.delete(RETURN_TO_PARAM)
  const query = params.toString()

  return query ? `${pathname}?${query}` : pathname
}
