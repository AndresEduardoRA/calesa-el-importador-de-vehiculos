'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { boliviaToday } from '@/lib/dates'
import { realArrivalDatesError } from '../lib/transport-real-dates'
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
  chile_arrived_at: string | null
  workshop_arrived_at: string | null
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
  const chileArrivedAt = s(formData.get('chile_arrived_at'))
  const workshopArrivedAt = s(formData.get('workshop_arrived_at'))
  // Espejo de `vehicle_transport_real_dates_guard`: la base es la que manda, esto avisa antes.
  const arrivalsError = realArrivalDatesError(
    { departedAt, chileArrivedAt, workshopArrivedAt },
    boliviaToday(),
  )
  if (arrivalsError) {
    return { error: arrivalsError }
  }

  return {
    carrier_company_id: s(formData.get('carrier_company_id')),
    origin_port_id: s(formData.get('origin_port_id')),
    destination_port_id: s(formData.get('destination_port_id')),
    container_number: s(formData.get('container_number')),
    booking_reference: s(formData.get('booking_reference')),
    departed_at: departedAt,
    eta,
    chile_arrived_at: chileArrivedAt,
    workshop_arrived_at: workshopArrivedAt,
    notes: s(formData.get('notes')),
  }
}

/**
 * Alta o edición de `vehicle_transport`, en una sola action: es una fila 1:1
 * (PK = `vehicle_id`), así que no hay "crear" vs. "editar" del lado de la
 * base — `upsert` sobre esa PK cubre las dos. La RLS (`logistics.transport.write`)
 * es el candado real; esto sólo da un mensaje legible para el caso de fechas
 * invertidas antes de llegar a la base. Las dos llegadas reales se validan igual
 * (`realArrivalDatesError`); si aun así la base las rechaza (23514, p. ej. otra
 * pestaña cambió la salida), su mensaje ya viene legible y es el que se muestra.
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
  const user = await getSessionUser(supabase)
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
