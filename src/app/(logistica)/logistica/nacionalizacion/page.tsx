import { permanentRedirect } from 'next/navigation'

/**
 * `/logistica/nacionalizacion` se llama `/logistica/declaraciones` desde G0
 * (§A.2). Redirige 308 **preservando la query**, y eso no es cosmético: el
 * `?open=<id>` que abre una declaración concreta lo emiten **tres productores
 * fuera de logística** —el inicio de admin (`admin-alert-display.ts`), la ficha
 * de vehículo (`vehicle-logistics-detail.tsx`) y las filas de `DeadlinesCard`—.
 * Sin preservarlo, los tres seguirían llegando pero a la lista sin abrir nada.
 *
 * §A.2 apunta en realidad a `/logistica/declaraciones/<id>`, la página de
 * detalle: la construye **G8**. Hasta entonces el destino conserva el drawer,
 * que es lo que hoy existe.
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
