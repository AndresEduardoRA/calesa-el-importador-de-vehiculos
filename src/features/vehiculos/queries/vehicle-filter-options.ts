import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { Port, VehicleState } from '@/types/database'

export interface VehicleFilterOptions {
  states: Pick<VehicleState, 'id' | 'name' | 'color'>[]
  ports: Pick<Port, 'id' | 'name'>[]
  fuelTypes: string[]
  drivetrains: string[]
  titleCodes: string[]
}

/**
 * Catálogos del panel de filtros de inventario. Todo pasa por RLS: si el
 * usuario no ve puertos o estados, esos grupos simplemente no se renderizan.
 *
 * Los valores de texto libre (`fuel_type`, `drivetrain`, `title_code`) salen
 * de `vehicle_filter_facets()` (migración 20261030170000): los valores
 * distintos entre los vehículos vivos, recorridos por saltos sobre un índice
 * parcial por columna, en una fila con tres arrays. Antes se deducían de las
 * 2000 filas más recientes, que PostgREST cortaba en 1000 sin avisar: un valor
 * que sólo tenían filas viejas desaparecía del filtro aunque hubiera vehículos
 * con él (`.claude/rules/escala.md`; medido con 50.000: 67 KB para encontrar 6
 * de 8, 3 de 4 y 9 de 12). La función devuelve los valores crudos; recortar
 * espacios, descartar vacíos y ordenar en español sigue siendo de acá.
 */
export async function getVehicleFilterOptions(): Promise<VehicleFilterOptions> {
  const supabase = await createClient()

  const [statesRes, portsRes, facetsRes] = await Promise.all([
    supabase
      .from('vehicle_states')
      .select('id, name, color')
      .eq('is_active', true)
      .order('sort_order'),
    supabase.from('ports').select('id, name').order('name'),
    supabase.rpc('vehicle_filter_facets').single(),
  ])

  if (facetsRes.error) {
    // No se traga: el panel sale sin esos tres grupos y la consola dice por qué
    // (lo típico, el esquema sin la migración 20261030170000).
    console.error('getVehicleFilterOptions:', facetsRes.error.message)
  }
  const facets = facetsRes.data

  return {
    states: statesRes.data ?? [],
    ports: portsRes.data ?? [],
    fuelTypes: cleaned(facets?.fuel_types),
    drivetrains: cleaned(facets?.drivetrains),
    titleCodes: cleaned(facets?.title_codes),
  }
}

/** Sin espacios alrededor, sin vacíos, sin repetidos y en orden español. */
function cleaned(values: string[] | undefined): string[] {
  const set = new Set<string>()
  for (const value of values ?? []) {
    const v = value.trim()
    if (v) {
      set.add(v)
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'es'))
}
