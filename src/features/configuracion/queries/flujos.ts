import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { VehicleState, VehicleStateTransition } from '@/types/database'

export type FlujosData = {
  states: VehicleState[]
  transitions: VehicleStateTransition[]
}

export async function getFlujosData(): Promise<FlujosData> {
  const supabase = await createClient()

  const [{ data: states }, { data: transitions }] = await Promise.all([
    supabase
      .from('vehicle_states')
      .select('*')
      .order('sort_order')
      .returns<VehicleState[]>(),
    supabase
      .from('vehicle_state_transitions')
      .select('*')
      .returns<VehicleStateTransition[]>(),
  ])

  return {
    states: states ?? [],
    transitions: transitions ?? [],
  }
}
