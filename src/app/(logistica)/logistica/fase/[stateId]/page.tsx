import { permanentRedirect } from 'next/navigation'

/**
 * Nivel 2 del explorador de carpetas, retirado en G11 (§A.1). Lo reemplaza el
 * **agrupado por fase de La cadena**: la misma información —fase y conteo— pero
 * con las filas ya desplegadas, sin un clic de por medio.
 *
 * La fase viaja como `?fase=`, que es el mismo param del filtro que ya honra
 * `/logistica/cadena`, así que el destino muestra exactamente el mismo
 * conjunto que mostraba esta ruta.
 *
 * **`?por=` se descarta a propósito** (§A.2): agrupar por embarque o por DUI
 * dejó de ser un nivel de navegación y pasó a ser la columna «Pertenece a».
 * Traducirlo a algo sería inventar un destino que no existe. `?page=` tampoco
 * viaja: La cadena pagina con «Cargar más», no con offset en la URL.
 */
export default async function FaseRedirectPage({
  params,
  searchParams,
}: {
  params: Promise<{ stateId: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { stateId } = await params
  const sp = await searchParams

  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(sp)) {
    if (value != null && key !== 'por' && key !== 'page' && key !== 'fase') {
      qs.set(key, value)
    }
  }
  qs.set('fase', stateId)
  permanentRedirect(`/logistica/cadena?${qs.toString()}`)
}
