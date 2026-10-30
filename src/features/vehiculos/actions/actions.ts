'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { boliviaToday } from '@/lib/dates'
import type { VehiclePaymentPurpose } from '@/types/database'
import { imagesToColumns } from '@/features/vehiculos/lib/vehicle-images'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import { explainZeroRowUpdate } from '@/features/vehiculos/queries/vehicle-update-access'
import type { UpdateVehicleResult } from '@/features/vehiculos/types'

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

// ─── Vehicle CRUD ─────────────────────────────────────────────────────────────

export async function updateVehicleImages(
  vehicleId: string,
  urls: string[],
): Promise<UpdateVehicleResult & { ok?: true }> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { data, error } = await supabase
    .from('vehicles')
    .update({
      ...imagesToColumns(urls),
      updated_by: user.id,
    })
    .eq('id', vehicleId)
    .select('id')

  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    // 0 filas sin error: la RLS no avisa. Antes esto devolvía `{ ok: true }` y
    // la pantalla anunciaba «Imágenes actualizadas» sin haber guardado nada.
    return explainZeroRowUpdate(vehicleId)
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
  const user = await getSessionUser(supabase)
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
    // «Es pago de chapería»: sólo los marcados cuentan para el % de la chapería del vehículo.
    purpose: formData.get('is_bodywork') === 'on' ? 'bodywork' : 'vehicle',
    created_by: user.id,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  revalidatePath(`/logistica/vehiculo/${vehicleId}`)
  return { ok: true }
}

/**
 * Marca (o desmarca) un pago ya registrado como de chapería. Hace falta para los que se cargaron
 * antes de que existiera la casilla. Escribe directo bajo la RLS de `vehicle_payments` (editan
 * pagos el dueño y el admin no bloqueado, 20261008180000) y lo audita `log_payment_changes`. Si la
 * RLS no deja tocar la fila el UPDATE no da error, sólo 0 filas: se pide la fila de vuelta para
 * decirlo en vez de callar.
 */
export async function setVehiclePaymentPurpose(
  vehicleId: string,
  paymentId: string,
  purpose: VehiclePaymentPurpose,
) {
  if (purpose !== 'vehicle' && purpose !== 'bodywork') {
    return { error: 'Propósito de pago inválido.' }
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicle_payments')
    .update({ purpose })
    .eq('id', paymentId)
    .eq('vehicle_id', vehicleId)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error:
        'No se pudo cambiar el pago: sólo el dueño y los administradores editan pagos, y el pago tiene que seguir vivo.',
    }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  revalidatePath(`/logistica/vehiculo/${vehicleId}`)
  return { ok: true }
}

/**
 * Confirma un pago pendiente. Es un camino de ida desde la pantalla (no hay «desconfirmar»). Sólo
 * manda `is_confirmed`: quién y cuándo lo estampa `trg_vehicle_payments_confirmation`
 * (20261008190000), nunca esta action. Escribe bajo la RLS de `vehicle_payments` (dueño y admin no
 * bloqueado) y lo audita `log_payment_changes`.
 *
 * Idempotente: el UPDATE lleva `is_confirmed = false`, así que un segundo clic no toca la fila ni
 * deja otra auditoría; con 0 filas se relee el pago y, si ya estaba confirmado, es un éxito. Un
 * pago con devolución no se confirma desde acá (la pantalla tampoco lo ofrece).
 */
export async function confirmVehiclePayment(
  vehicleId: string,
  paymentId: string,
) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicle_payments')
    .update({ is_confirmed: true })
    .eq('id', paymentId)
    .eq('vehicle_id', vehicleId)
    .eq('is_confirmed', false)
    .eq('refund_status', 'none')
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    const { data: current, error: readError } = await supabase
      .from('vehicle_payments')
      .select('is_confirmed, refund_status')
      .eq('id', paymentId)
      .eq('vehicle_id', vehicleId)
      .maybeSingle()
    if (readError) {
      return { error: readError.message }
    }
    if (current?.is_confirmed) {
      revalidatePath(`/vehiculos/usa/${vehicleId}`)
      revalidatePath(`/logistica/vehiculo/${vehicleId}`)
      return { ok: true }
    }
    if (current && current.refund_status !== 'none') {
      return { error: 'Un pago con devolución no se confirma desde acá.' }
    }
    return {
      error:
        'No se pudo confirmar el pago: sólo el dueño y los administradores confirman pagos, y el pago tiene que seguir vivo.',
    }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  revalidatePath(`/logistica/vehiculo/${vehicleId}`)
  return { ok: true }
}

// ─── Interests ───────────────────────────────────────────────────────────────

export async function addVehicleInterest(
  vehicleId: string,
  leadId: string,
  note: string | null,
) {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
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
  const user = await getSessionUser(supabase)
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
    is_client_visible: formData.get('is_client_visible') === 'on',
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

/**
 * Confirma si el usuario actual tiene `logistics.document.write`.
 *
 * Único uso: desambiguar el `!data` de
 * `setVehicleDocumentClientVisible` (`vehicle-documents.client.ts`), donde la
 * policy de UPDATE de `vehicle_documents` (`has_permission('logistics.document.write')`)
 * y la de SELECT (`has_permission('logistics.read.all') OR
 * can_access_vehicle_logistics(vehicle_id)`) son predicados independientes —
 * un UPDATE que sí escribió puede devolver una fila vacía igual. Pasa por el
 * único gate de permisos permitido (`getEffectivePermissions()`, vía
 * `getLogisticsPermissions()`); no llama a `has_permission()` directo, que el
 * lint prohíbe fuera de `@/features/auth/lib/permissions`.
 */
export async function checkCanWriteVehicleDocuments(): Promise<boolean> {
  const { canWriteDocuments } = await getLogisticsPermissions()
  return canWriteDocuments
}

export async function updateVehicleFollowUp(
  vehicleId: string,
  followUpId: string,
  formData: FormData,
) {
  const supabase = await createClient()
  const isReminder = formData.get('is_reminder') === 'on'
  // `.select()` + comprobar la fila: la policy `"vehicle_follow_ups: editar"`
  // exige `created_by = auth.uid()` o admin/owner. Un asesor editando el
  // seguimiento de un colega no cumple ninguna de las dos, así que el UPDATE
  // afecta cero filas sin devolver error — sin este chequeo la UI mostraría
  // "Guardado" sin haber guardado nada.
  const { data, error } = await supabase
    .from('vehicle_follow_ups')
    .update({
      type: (s(formData.get('type')) ?? 'note') as never,
      visibility: (s(formData.get('visibility')) ?? 'private') as never,
      summary: s(formData.get('summary')) ?? '',
      detail: s(formData.get('detail')),
      is_reminder: isReminder,
      reminder_at: isReminder ? s(formData.get('reminder_at')) : null,
      is_client_visible: formData.get('is_client_visible') === 'on',
    })
    .eq('id', followUpId)
    .eq('vehicle_id', vehicleId)
    .select('id')
    .maybeSingle()
  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo guardar: no tenés permiso para editar este seguimiento (o ya no existe).',
    }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

/**
 * Toggle inline del listado, sin reabrir el modal de edición completo.
 * Misma policy que `updateVehicleFollowUp` (`"vehicle_follow_ups: editar"`:
 * `created_by = auth.uid()` o admin/owner) — no se duplica el chequeo de
 * *qué* permite escribir, pero sí hace falta comprobar *si* escribió: la
 * policy de SELECT de esta tabla es un superconjunto de la de UPDATE, así
 * que `!data` tras el `.select()` sólo puede significar que RLS rechazó el
 * UPDATE, nunca un falso negativo por no poder releer una fila sí escrita.
 */
export async function setVehicleFollowUpClientVisible(
  vehicleId: string,
  followUpId: string,
  visible: boolean,
) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicle_follow_ups')
    .update({ is_client_visible: visible })
    .eq('id', followUpId)
    .eq('vehicle_id', vehicleId)
    .select('id')
    .maybeSingle()
  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return {
      error:
        'No se pudo guardar: no tenés permiso para editar este seguimiento (o ya no existe).',
    }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}
