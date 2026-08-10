import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { Port, VehicleState } from '@/types/database'

/**
 * Techo de filas leídas para deducir los valores distintos de las columnas de
 * texto libre (`fuel_type`, `drivetrain`, `title_code`). Se leen solo esas tres
 * columnas: nunca se traen filas de inventario completas para poblar el panel.
 */
const DISTINCT_SCAN_LIMIT = 2000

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
 */
export async function getVehicleFilterOptions(): Promise<VehicleFilterOptions> {
  const supabase = await createClient()

  const [statesRes, portsRes, freeTextRes] = await Promise.all([
    supabase
      .from('vehicle_states')
      .select('id, name, color')
      .eq('is_active', true)
      .order('sort_order'),
    supabase.from('ports').select('id, name').order('name'),
    supabase
      .from('vehicles')
      .select('fuel_type, drivetrain, title_code')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(DISTINCT_SCAN_LIMIT),
  ])

  const fuel = new Set<string>()
  const drive = new Set<string>()
  const title = new Set<string>()
  for (const row of freeTextRes.data ?? []) {
    addClean(fuel, row.fuel_type)
    addClean(drive, row.drivetrain)
    addClean(title, row.title_code)
  }

  return {
    states: statesRes.data ?? [],
    ports: portsRes.data ?? [],
    fuelTypes: sorted(fuel),
    drivetrains: sorted(drive),
    titleCodes: sorted(title),
  }
}

function addClean(set: Set<string>, value: string | null) {
  const v = value?.trim()
  if (v) {
    set.add(v)
  }
}

function sorted(set: Set<string>): string[] {
  return [...set].sort((a, b) => a.localeCompare(b, 'es'))
}
