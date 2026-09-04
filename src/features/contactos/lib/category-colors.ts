/**
 * `contact_categories` no tiene columna `color` (a diferencia de `roles` o
 * `lead_tags`). Mapa fijo por nombre para las 6 categorías sembradas; una
 * categoría futura sin entrada acá cae al gris de `FALLBACK_COLOR` hasta que
 * la pestaña de administración de Categorías (fuera de alcance de este
 * prompt) le asigne un color propio.
 */
const CATEGORY_COLORS: Record<string, string> = {
  Naviera: '#2563eb',
  Despachante: '#7c3aed',
  'Chapería / taller': '#d97706',
  'Grúa / transporte': '#059669',
  'Warehouse / patio': '#0891b2',
  Subasta: '#dc2626',
}

const FALLBACK_COLOR = '#94a3b8'

export function categoryColor(name: string): string {
  return CATEGORY_COLORS[name] ?? FALLBACK_COLOR
}
