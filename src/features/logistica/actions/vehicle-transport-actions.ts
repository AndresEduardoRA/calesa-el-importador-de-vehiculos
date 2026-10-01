'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { ActionResult } from '../types'

// Duplicado deliberado del mismo helper en otras actions de la feature: un
// archivo 'use server' solo puede exportar funciones async.
function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}

interface TransportFields {
  carrier_company_id: string | null
  origin_port_id: string | null
  destination_port_id: string | null
  container_number: string | null
  booking_reference: string | null
  departed_at: string | null
  eta: string | null
  notes: string | null
}

function parseTransportFields(
  formData: FormData,
): TransportFields | { error: string } {
  const departedAt = s(formData.get('departed_at'))
  const eta = s(formData.get('eta'))
  if (departedAt && eta && eta < departedAt) {
    return {
      error: 'La llegada estimada no puede ser anterior a la salida.',
    }
  }

  return {
    carrier_company_id: s(formData.get('carrier_company_id')),
    origin_port_id: s(formData.get('origin_port_id')),
    destination_port_id: s(formData.get('destination_port_id')),
    container_number: s(formData.get('container_number')),
    booking_reference: s(formData.get('booking_reference')),
    departed_at: departedAt,
    eta,
    notes: s(formData.get('notes')),
  }
}

/**
 * Alta o edición de `vehicle_transport`, en una sola action: es una fila 1:1
 * (PK = `vehicle_id`), así que no hay "crear" vs. "editar" del lado de la
 * base — `upsert` sobre esa PK cubre las dos. La RLS (`logistics.transport.write`)
 * es el candado real; esto sólo da un mensaje legible para el caso de fechas
 * invertidas antes de llegar a la base.
 */
export async function upsertVehicleTransport(
  vehicleId: string,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = parseTransportFields(formData)
  if ('error' in parsed) {
    return parsed
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase.from('vehicle_transport').upsert(
    {
      vehicle_id: vehicleId,
      ...parsed,
      updated_by: user.id,
    },
    { onConflict: 'vehicle_id' },
  )
  if (error) {
    return { error: error.message }
  }

  revalidatePath(`/logistica/vehiculo/${vehicleId}`)
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}
