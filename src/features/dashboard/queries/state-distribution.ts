import 'server-only'
import { createClient } from '@/lib/supabase/server'

export async function getVehicleCountsByState(
  states: { id: string; name: string; color: string }[],
): Promise<
  { state: { id: string; name: string; color: string }; count: number }[]
> {
  const supabase = await createClient()
  return Promise.all(
    states.map(async (s) => {
      const { count } = await supabase
        .from('vehicles')
        .select('*', { count: 'exact', head: true })
        .is('deleted_at', null)
        .eq('current_state_id', s.id)
      return { state: s, count: count ?? 0 }
    }),
  )
}
