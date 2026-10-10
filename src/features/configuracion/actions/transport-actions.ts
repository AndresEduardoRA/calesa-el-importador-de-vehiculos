'use server'

import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import type {
  TransportRateInput,
  TransportRouteInput,
} from '@/features/configuracion/types'

// Las tarifas de transporte se editan desde el modal de transporte del
// cotizador (`TransportModal`), no desde el panel de configuración.

/**
 * Crea la fila de `transport_routes` para una clave que todavía no existe
 * (`usa_chile` / `usa_bolivia` / `china`). Sin esto, si la ruta nunca se
 * sembró en la BD, admin/owner no tienen forma de empezar a cargar tarifas:
 * `createTransportRate` exige un `route_id` existente.
 */
export async function createTransportRoute(input: {
  key: string
  name: string
}) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)

  const { data, error } = await supabase
    .from('transport_routes')
    .insert({
      key: input.key,
      name: input.name,
      created_by: user?.id ?? null,
    })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }
  return { ok: true, id: data.id }
}

export async function updateTransportRoute(
  id: string,
  input: TransportRouteInput,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)

  const { error } = await supabase
    .from('transport_routes')
    .update({
      name: input.name,
      origins: input.origins,
      note: input.note,
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function createTransportRate(
  routeId: string,
  input: TransportRateInput,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.from('transport_rates').insert({
    route_id: routeId,
    category: input.category,
    office_price: input.office_price,
    client_price: input.client_price,
    sort_order: input.sort_order,
    body_styles: input.body_styles,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function updateTransportRate(
  id: string,
  input: TransportRateInput,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from('transport_rates')
    .update({
      category: input.category,
      office_price: input.office_price,
      client_price: input.client_price,
      sort_order: input.sort_order,
      is_active: input.is_active ?? true,
      body_styles: input.body_styles,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function deleteTransportRate(id: string) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.from('transport_rates').delete().eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}
