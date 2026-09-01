'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { boliviaToday } from '@/lib/dates'
import { normFuel } from '@/features/vehiculos/lib/vehicle-fields'
import { imagesToColumns } from '@/features/vehiculos/lib/vehicle-images'
import { detectPlatformFromUrl } from '@/features/vehiculos/lib/vehicle-auction/platform'
import type { ActionResult } from '@/features/vehiculos/types'

// ─── Helpers ──────────────────────────────────────────────────────────────────

// ─── Form helpers ─────────────────────────────────────────────────────────────

function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}

function n(v: FormDataEntryValue | null): number | null {
  const t = s(v)
  if (t == null) {
    return null
  }
  const num = Number(t)
  return Number.isFinite(num) ? num : null
}

function b(v: FormDataEntryValue | null): boolean | null {
  const t = s(v)
  return t === 'true' ? true : t === 'false' ? false : null
}

const ALLOWED_SALE_FLAGS = new Set([
  'BUY_NOW',
  'PRE_BID_OPEN',
  'HAS_RESERVE',
  'PURE_SALE',
])

/** Lee un array de checkboxes (text[]). Usa getAll, no get. */
function flags(formData: FormData, key: string): string[] {
  return formData
    .getAll(key)
    .map((v) => String(v).trim())
    .filter((v) => ALLOWED_SALE_FLAGS.has(v))
}

// ─── Vehicle CRUD ─────────────────────────────────────────────────────────────

/**
 * No redirige: devuelve el resultado y deja que el llamador decida.
 *
 * Antes hacía `redirect('/vehiculos/{id}')` acá dentro, y eso arrastraba a los
 * tres sitios que montan el formulario — el detalle (que perdía `?vtab=` y
 * `?vcot=`), el drawer del listado (que perdía filtros y página) y el
 * cotizador USA (que expulsaba al asesor del wizard a medio cotizar). Es el
 * mismo criterio ya documentado en `cotizaciones/china/actions.ts`.
 */
export async function updateVehicle(
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    redirect('/auth/login')
  }

  const sourceUrlValue = s(formData.get('source_url'))

  const { error } = await supabase
    .from('vehicles')
    .update({
      lot: s(formData.get('lot')) ?? '',
      name: s(formData.get('name')) ?? '',
      vin: s(formData.get('vin')),
      year: n(formData.get('year')),
      transmission: s(formData.get('transmission')) as never,
      color: s(formData.get('color')),
      mileage: n(formData.get('mileage')),
      location: s(formData.get('location')),
      engine_type: s(formData.get('engine_type')),
      cylinders: s(formData.get('cylinders')),
      drivetrain: s(formData.get('drivetrain')),
      fuel_type: normFuel(s(formData.get('fuel_type'))),
      has_key: b(formData.get('has_key')),
      title_code: s(formData.get('title_code')),
      run_and_drive: b(formData.get('run_and_drive')),
      buy_now_price: n(formData.get('buy_now_price')),
      estimated_retail_value: n(formData.get('estimated_retail_value')),
      primary_damage: s(formData.get('primary_damage')),
      secondary_damage: s(formData.get('secondary_damage')),
      vehicle_type: s(formData.get('vehicle_type')),
      body_style: s(formData.get('body_style')),
      auction_note: s(formData.get('auction_note')),
      image_url: s(formData.get('image_url')),
      image_url_2: s(formData.get('image_url_2')),
      image_url_3: s(formData.get('image_url_3')),
      image_url_4: s(formData.get('image_url_4')),
      image_url_5: s(formData.get('image_url_5')),
      auction_date: s(formData.get('auction_date')),
      auction_end_at: s(formData.get('auction_end_at')),
      yard_time_zone: s(formData.get('yard_time_zone')),
      auction_auto_state_id: s(formData.get('auction_auto_state_id')),
      sale_status: (s(formData.get('sale_status')) ?? 'UNKNOWN') as never,
      sale_flags: flags(formData, 'sale_flags'),
      source_url: sourceUrlValue,
      platform: detectPlatformFromUrl(sourceUrlValue),
      updated_by: user.id,
    })
    .eq('id', id)

  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${id}`)
  // El listado también: ahora que nadie navega, la fila detrás del drawer
  // tiene que reflejar el cambio.
  revalidatePath('/vehiculos')
  return { ok: true }
}

export async function updateVehicleImages(vehicleId: string, urls: string[]) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase
    .from('vehicles')
    .update({
      ...imagesToColumns(urls),
      updated_by: user.id,
    })
    .eq('id', vehicleId)

  if (error) {
    return { error: error.message }
  }
  revalidatePath('/vehiculos')
  return { ok: true }
}

export async function deleteVehicle(id: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_vehicle', { p_vehicle_id: id })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/vehiculos')
  return { ok: true }
}

// ─── State & lead linking ─────────────────────────────────────────────────────

export async function changeVehicleState(
  vehicleId: string,
  toStateId: string,
  note: string | null,
) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('change_vehicle_state', {
    p_vehicle_id: vehicleId,
    p_to_state_id: toStateId,
    ...(note != null ? { p_note: note } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

export async function linkVehicleToLead(
  vehicleId: string,
  leadId: string,
  notes: string | null,
) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('link_vehicle_to_lead', {
    p_vehicle_id: vehicleId,
    p_lead_id: leadId,
    ...(notes != null ? { p_notes: notes } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

export async function unlinkVehicleFromLead(
  vehicleId: string,
  notes: string | null,
) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('unlink_vehicle_from_lead', {
    p_vehicle_id: vehicleId,
    ...(notes != null ? { p_notes: notes } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

// ─── Payments & follow-ups ────────────────────────────────────────────────────

export async function addVehiclePayment(vehicleId: string, formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase.from('vehicle_payments').insert({
    vehicle_id: vehicleId,
    lead_id: s(formData.get('lead_id')) ?? '',
    concept: s(formData.get('concept')) ?? '',
    amount_usd: n(formData.get('amount_usd')),
    amount_bob: n(formData.get('amount_bob')),
    payment_method: (s(formData.get('payment_method')) ?? 'cash') as never,
    payment_date: s(formData.get('payment_date')) ?? boliviaToday(),
    reference: s(formData.get('reference')),
    note: s(formData.get('note')),
    is_confirmed: formData.get('is_confirmed') === 'on',
    created_by: user.id,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

// ─── Interests ───────────────────────────────────────────────────────────────

export async function addVehicleInterest(
  vehicleId: string,
  leadId: string,
  note: string | null,
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase.from('vehicle_interests').upsert(
    {
      vehicle_id: vehicleId,
      lead_id: leadId,
      advisor_id: user.id,
      note,
      is_active: true,
    },
    { onConflict: 'vehicle_id,lead_id' },
  )
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

export async function removeVehicleInterest(
  vehicleId: string,
  interestId: string,
) {
  const supabase = await createClient()
  const { error } = await supabase
    .from('vehicle_interests')
    .update({ is_active: false })
    .eq('id', interestId)
    .eq('vehicle_id', vehicleId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

// ─── Reservations ─────────────────────────────────────────────────────────────

export async function createVehicleReservation(
  vehicleId: string,
  formData: FormData,
) {
  const supabase = await createClient()
  const leadId = s(formData.get('lead_id'))
  if (!leadId) {
    return { error: 'Lead requerido' }
  }

  const depositUsd = n(formData.get('deposit_usd'))
  const depositBob = n(formData.get('deposit_bob'))

  const { error } = await supabase.rpc('create_reservation', {
    p_vehicle_id: vehicleId,
    p_lead_id: leadId,
    ...(depositUsd != null ? { p_deposit_usd: depositUsd } : {}),
    ...(depositBob != null ? { p_deposit_bob: depositBob } : {}),
    p_method: (s(formData.get('method')) ?? 'cash') as never,
    ...(s(formData.get('reference'))
      ? { p_reference: s(formData.get('reference'))! }
      : {}),
    ...(s(formData.get('notes')) ? { p_notes: s(formData.get('notes'))! } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

export async function confirmVehicleReservation(
  vehicleId: string,
  reservationId: string,
) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('confirm_reservation', {
    p_reservation_id: reservationId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

export async function releaseVehicleReservation(
  vehicleId: string,
  reservationId: string,
) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('release_reservation', {
    p_reservation_id: reservationId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

export async function notifyReservationWin(
  vehicleId: string,
  reservationId: string,
  note: string | null,
) {
  const supabase = await createClient()
  const { error } = await supabase.rpc('notify_reservation_win', {
    p_reservation_id: reservationId,
    ...(note ? { p_note: note } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

export async function setPaymentRefund(
  vehicleId: string,
  paymentId: string,
  formData: FormData,
) {
  const supabase = await createClient()
  const refundStatus = s(formData.get('refund_status')) ?? 'none'
  const amountUsd = n(formData.get('amount_usd'))
  const amountBob = n(formData.get('amount_bob'))
  const { error } = await supabase.rpc('set_payment_refund', {
    p_payment_id: paymentId,
    p_refund_status: refundStatus,
    ...(amountUsd != null ? { p_amount_usd: amountUsd } : {}),
    ...(amountBob != null ? { p_amount_bob: amountBob } : {}),
    ...(s(formData.get('method'))
      ? { p_method: s(formData.get('method'))! as never }
      : {}),
    ...(s(formData.get('reference'))
      ? { p_reference: s(formData.get('reference'))! }
      : {}),
    ...(s(formData.get('reason'))
      ? { p_reason: s(formData.get('reason'))! }
      : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

export async function addVehicleFollowUp(
  vehicleId: string,
  formData: FormData,
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const isReminder = formData.get('is_reminder') === 'on'
  const { error } = await supabase.from('vehicle_follow_ups').insert({
    vehicle_id: vehicleId,
    created_by: user.id,
    type: (s(formData.get('type')) ?? 'note') as never,
    visibility: (s(formData.get('visibility')) ?? 'private') as never,
    summary: s(formData.get('summary')) ?? '',
    detail: s(formData.get('detail')),
    is_reminder: isReminder,
    reminder_at: isReminder ? s(formData.get('reminder_at')) : null,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

export async function updateVehicleFollowUp(
  vehicleId: string,
  followUpId: string,
  formData: FormData,
) {
  const supabase = await createClient()
  const isReminder = formData.get('is_reminder') === 'on'
  const { error } = await supabase
    .from('vehicle_follow_ups')
    .update({
      type: (s(formData.get('type')) ?? 'note') as never,
      visibility: (s(formData.get('visibility')) ?? 'private') as never,
      summary: s(formData.get('summary')) ?? '',
      detail: s(formData.get('detail')),
      is_reminder: isReminder,
      reminder_at: isReminder ? s(formData.get('reminder_at')) : null,
    })
    .eq('id', followUpId)
    .eq('vehicle_id', vehicleId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}
