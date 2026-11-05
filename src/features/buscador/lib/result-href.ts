/**
 * Ninguna fila del buscador global trae `url`/`href` — se construyen acá, por
 * `id`, nunca con el término de búsqueda (el término no puede tocar la URL
 * bajo ninguna circunstancia).
 */

export function leadHref(id: string): string {
  return `/leads/${id}`
}

export function vehicleHref(id: string): string {
  return `/vehiculos/usa/${id}`
}

/**
 * `?origen=china&cvid=` es el contrato de `china-catalog-client.tsx`
 * (`useUrlState('cvid', ...)`), no una constante compartida — si ese
 * componente renombra el query param, este enlace queda roto en silencio. No
 * hay forma de evitar ese acoplamiento sin tocar `catalogo`, fuera de
 * alcance de esta feature.
 */
export function catalogChinaHref(id: string): string {
  return `/vehiculos?origen=china&cvid=${id}`
}

/** Mismo acoplamiento que `catalogChinaHref`, contra `office-catalog-client.tsx` (`ovid`). */
export function catalogOfficeHref(id: string): string {
  return `/vehiculos?origen=oficina&ovid=${id}`
}

/**
 * Mismo acoplamiento, contra `dealer-catalog-client.tsx` (`dvid`). A diferencia de `cvid`, `dvid` lo lee **la
 * página por id** (`getDealerVehicle`), así que abre el drawer aunque la ficha no esté en la primera página de
 * la lista (docs/catalogo-dealer.md §6.2).
 */
export function catalogDealerHref(id: string): string {
  return `/vehiculos?origen=dealer&dvid=${id}`
}
