'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import { isBodyworkCurrency } from '../lib/bodywork'

export type SaveBodyworkResult =
  { ok: true } | { error: string; conflict?: true }

// Duplicado deliberado del mismo helper en otras actions de la feature: un
// archivo 'use server' solo puede exportar funciones async.
function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}

/**
 * Guarda la chapería de un vehículo por `set_vehicle_bodywork`, la única puerta (DEFINER,
 * `logistics.bodywork.write`). La base valida todo (moneda, monto, taller, permiso, acceso) y sus
 * mensajes ya vienen legibles; acá sólo se lee el formulario y se avisa antes lo que se puede
 * avisar sin ir a la base (un monto que no es número).
 *
 * `expectedUpdatedAt` es el `updated_at` que la pantalla vio (vacío = no había fila): si otra
 * pestaña guardó entretanto, la base levanta `PT409` y el resultado lleva `conflict: true` para que
 * la pantalla invite a recargar.
 */
export async function saveVehicleBodywork(
  vehicleId: string,
  formData: FormData,
): Promise<SaveBodyworkResult> {
  const rawAmount = s(formData.get('budget_amount'))
  const amount = rawAmount == null ? null : Number(rawAmount.replace(',', '.'))
  if (amount != null && (!Number.isFinite(amount) || amount < 0)) {
    return {
      error:
        'El presupuesto tiene que ser un número mayor o igual a 0 (0 = no lleva chapería).',
    }
  }
  const currency = s(formData.get('budget_currency'))
  if (!isBodyworkCurrency(currency)) {
    return { error: 'La moneda del presupuesto tiene que ser USD o BOB.' }
  }
  const shopId = s(formData.get('shop_company_id'))
  const notes = s(formData.get('notes'))
  const expectedUpdatedAt = s(formData.get('expected_updated_at'))

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_vehicle_bodywork', {
    p_vehicle_id: vehicleId,
    p_budget_currency: currency,
    ...(amount != null ? { p_budget_amount: amount } : {}),
    ...(shopId ? { p_shop_company_id: shopId } : {}),
    ...(notes ? { p_notes: notes } : {}),
    ...(expectedUpdatedAt ? { p_expected_updated_at: expectedUpdatedAt } : {}),
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidatePath(`/logistica/vehiculo/${vehicleId}`)
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}
