const STORAGE_KEY = 'leads-list:return-to'

export interface SavedListPosition {
  leadId: string
  page: number
  filterKey: string
}

/**
 * Guarda a qué lead volver y cuántos lotes tenía cargados el listado, justo
 * antes de navegar a la página completa del detalle. `sessionStorage` puede
 * fallar en navegación privada; restaurar la posición es un extra, así que
 * un fallo acá no debe romper la navegación.
 */
export function saveListPosition(pos: SavedListPosition): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pos))
  } catch {
    // Restaurar posición es un extra — sin sessionStorage simplemente no se aplica.
  }
}

/** Lee y borra (uso único) la posición guardada, solo si el filtro coincide. */
export function takeListPosition(filterKey: string): SavedListPosition | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return null
    }
    sessionStorage.removeItem(STORAGE_KEY)
    const saved = JSON.parse(raw) as SavedListPosition
    return saved.filterKey === filterKey ? saved : null
  } catch {
    return null
  }
}
