/** Forma mínima que necesita esta lógica — cubre `VehicleQuoteLinkHistoryItem`
 * y el `QuoteDetail` completo (misma vista previa que la de "entregada"). */
export interface VehicleQuoteStatusEntry {
  id: string
  kind: string
  status: string
}

/**
 * Saca de la lista la cotización que se está editando: no cuenta contra sí
 * misma ni en el conteo de "cotizado" ni en el historial que se muestra. Vive
 * separada del fetch para que esta regla sea un solo lugar puro y testeado,
 * en vez de confiar en que el `.neq()` de turno la aplique bien.
 */
export function excludeQuote<T extends { id: string }>(
  items: readonly T[],
  excludeId?: string | null | undefined,
): T[] {
  return excludeId ? items.filter((item) => item.id !== excludeId) : [...items]
}

/** "Entregada" = `kind: 'final'` y `status: 'active'` — mismo criterio que en
 * el resto de la app (`getDeliveredQuoteForVehicleLink`, listado, etc.). */
export function isDeliveredQuoteEntry(item: VehicleQuoteStatusEntry): boolean {
  return item.kind === 'final' && item.status === 'active'
}
