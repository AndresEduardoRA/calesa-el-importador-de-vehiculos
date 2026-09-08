import { permanentRedirect } from 'next/navigation'

/**
 * `/logistica/nacionalizacion` se llama `/logistica/declaraciones` desde G0
 * (§A.2). Redirige 308 **preservando la query**, y eso no es cosmético: el
 * `?open=<id>` que abría una declaración concreta lo emitían cuatro
 * productores, y aunque G11 los migró a `/logistica/declaraciones/<id>`, el
 * param sigue vivo en notificaciones ya mandadas, pestañas abiertas y
 * marcadores. Preservarlo encadena los dos redirects —acá a
 * `/declaraciones?open=<id>`, y de ahí al 308 de esa página hacia
 * `/declaraciones/<id>`— así que un enlace viejo aterriza en el detalle, no en
 * la lista.
 *
 * **Ninguna nav apunta acá desde G0**: esta ruta existe solo para el tráfico ya
 * emitido. Es el caso de «bookmark viejo» que §D/G11 pide no dejar en 404.
 */
export default async function NacionalizacionRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const sp = await searchParams
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(sp)) {
    if (value != null) {
      params.set(key, value)
    }
  }
  const qs = params.toString()
  permanentRedirect(
    qs ? `/logistica/declaraciones?${qs}` : '/logistica/declaraciones',
  )
}
