import { permanentRedirect } from 'next/navigation'

/**
 * `/catalogo` se retiró en favor de `/vehiculos?origen=`. Esta página solo
 * redirige (308) preservando la query completa: hay enlaces de WhatsApp y
 * `returnTo` guardados en `sessionStorage` apuntando acá.
 */
export default async function CatalogoRedirectPage({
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
  permanentRedirect(qs ? `/vehiculos?${qs}` : '/vehiculos')
}
