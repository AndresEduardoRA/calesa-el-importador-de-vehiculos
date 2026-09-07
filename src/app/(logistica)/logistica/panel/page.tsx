import { permanentRedirect } from 'next/navigation'

/**
 * `/logistica/panel` se llama `/logistica/medicion` desde G0 (§A.2). Esta
 * página solo redirige (308) preservando la query completa: el filtro de la
 * pantalla viaja ahí (`?fase=`, `?q=`, `?dias=`, `?embarque=`…) y perderlo
 * dejaría al usuario en el panel sin filtrar, sin decirle por qué.
 *
 * Molde: `(dashboard)/catalogo/page.tsx`, el otro 308 del repo.
 */
export default async function PanelRedirectPage({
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
  permanentRedirect(qs ? `/logistica/medicion?${qs}` : '/logistica/medicion')
}
