/**
 * El detalle abierto por `?cvid=` vive en una lista que se pagina en el
 * browser (`ChinaCatalogClient`): en el primer render tras cualquier montaje
 * `rows` todavía no llegó, así que "no está en `rows`" no es lo mismo que
 * "no existe". Solo se decide borrar `cvid` una vez que el fetch resolvió
 * con éxito y aun así no lo trae — nunca mientras está en vuelo, y nunca si
 * falló (ahí no se sabe si existe o no).
 */
export function shouldClearStaleDetailId({
  detailId,
  found,
  loaded,
  error,
}: {
  detailId: string | null
  found: boolean
  loaded: boolean
  error: boolean
}): boolean {
  return detailId !== null && loaded && !error && !found
}
