import type { FilterOptionItem } from '@/components/ui/filters/types'
import type { ChinaFilterOptions } from './china-filters'
import type { ChinaState } from '../types'

/**
 * Las opciones del panel de filtros. Hoy sólo la fase (el resto son filtros de texto): todas las
 * fases, también las jubiladas, porque una unidad puede seguir parada en una que ya no está activa.
 * Puro: lo arma la página con las fases que ya leyó.
 */
export function getChinaFilterOptions(
  states: readonly ChinaState[],
): ChinaFilterOptions {
  const options: FilterOptionItem[] = states.map((s) => ({
    value: s.id,
    label: s.isActive ? s.name : `${s.name} (inactiva)`,
    color: s.color,
  }))
  return { states: options }
}
