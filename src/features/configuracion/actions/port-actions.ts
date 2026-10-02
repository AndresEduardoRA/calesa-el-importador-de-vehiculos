'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/features/auth/lib/auth'
import type { Json } from '@/types/database'

type PortPayload = {
  name: string
  code?: string | null
  country?: string | null
  city?: string | null
  address?: string | null
  latitude: number
  longitude: number
  area?: Json | null
  is_available?: boolean
  color?: string
  notes?: string | null
}

export async function createPort(payload: PortPayload) {
  const profile = await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { error } = await supabase.from('ports').insert({
    ...payload,
    created_by: profile.id,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion')
  revalidatePath('/configuracion/puertos')
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function updatePort(id: string, payload: Partial<PortPayload>) {
  const profile = await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { error } = await supabase
    .from('ports')
    .update({
      ...payload,
      updated_by: profile.id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion')
  revalidatePath('/configuracion/puertos')
  revalidatePath('/dashboard')
  return { ok: true }
}

/**
 * Sin `force`, cuenta embarques/transportes/repuestos/vehículos que
 * referencian el puerto antes de borrar: las FK (`shipments.origin_port_id`/
 * `destination_port_id`, `vehicle_transport.origin_port_id`/
 * `destination_port_id`, `part_items.origin_port_id`/`destination_port_id`,
 * `vehicles.port_id`) son `ON DELETE SET NULL`, así que un borrado directo los
 * deja huérfanos en silencio. Si hay referencias, devuelve el conteo sin
 * borrar — el llamador decide entre deshabilitar o reintentar con `force`.
 *
 * `partItems` lo cuenta la RLS de `part_items`: quien no tenga
 * `parts.project.read` (un admin al que el dueño se la quitó) ve 0, como pasa
 * con `vehicle_transport` y `logistics.read.all`. No es un hueco nuevo: el
 * borrado nunca se frena, sólo se avisa.
 */
export async function deletePort(id: string, options?: { force?: boolean }) {
  await requireRole('admin', 'owner')
  const supabase = await createClient()

  if (!options?.force) {
    const [
      { count: shipmentsCount },
      { count: transportCount },
      { count: partItemsCount },
      { count: vehiclesCount },
    ] = await Promise.all([
      supabase
        .from('shipments')
        .select('id', { count: 'exact', head: true })
        .or(`origin_port_id.eq.${id},destination_port_id.eq.${id}`),
      supabase
        .from('vehicle_transport')
        .select('vehicle_id', { count: 'exact', head: true })
        .or(`origin_port_id.eq.${id},destination_port_id.eq.${id}`),
      supabase
        .from('part_items')
        .select('id', { count: 'exact', head: true })
        .or(`origin_port_id.eq.${id},destination_port_id.eq.${id}`),
      supabase
        .from('vehicles')
        .select('id', { count: 'exact', head: true })
        .eq('port_id', id),
    ])
    const operations = shipmentsCount ?? 0
    const transport = transportCount ?? 0
    const partItems = partItemsCount ?? 0
    const vehicles = vehiclesCount ?? 0
    if (operations > 0 || transport > 0 || partItems > 0 || vehicles > 0) {
      return {
        needsConfirmation: true as const,
        operations,
        transport,
        partItems,
        vehicles,
      }
    }
  }

  const { error } = await supabase.from('ports').delete().eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion')
  revalidatePath('/configuracion/puertos')
  revalidatePath('/dashboard')
  return { ok: true as const }
}

export async function togglePortAvailability(id: string, isAvailable: boolean) {
  const profile = await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { error } = await supabase
    .from('ports')
    .update({
      is_available: isAvailable,
      updated_by: profile.id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion')
  revalidatePath('/configuracion/puertos')
  revalidatePath('/dashboard')
  return { ok: true }
}
