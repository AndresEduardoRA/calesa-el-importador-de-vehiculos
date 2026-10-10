'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import type { ActionResult } from '@/features/vehiculos/types'

// Duplicados deliberadamente de actions.ts: un archivo 'use server' solo puede
// exportar funciones async (server actions), así que estos helpers de parseo
// no se pueden compartir importándolos desde ahí.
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

interface ExpenseFields {
  expense_category_id: string
  kind: 'external' | 'internal'
  contact_company_id: string | null
  currency: 'usd' | 'bob'
  amount: number
  exchange_rate_applied: number | null
  expense_date: string
  notes: string | null
}

/** Valida la forma del gasto antes de tocar la BD: mensajes en español, más
 * claros que la violación cruda del CHECK constraint que dispararía el mismo
 * error igualmente si algo se cuela. */
function parseExpenseFields(
  formData: FormData,
): ExpenseFields | { error: string } {
  const expenseCategoryId = s(formData.get('expense_category_id'))
  if (!expenseCategoryId) {
    return { error: 'La categoría es obligatoria' }
  }
  const kind = s(formData.get('kind')) === 'internal' ? 'internal' : 'external'
  const contactCompanyId = s(formData.get('contact_company_id'))
  if (kind === 'external' && !contactCompanyId) {
    return { error: 'Un gasto externo requiere proveedor' }
  }
  const currency = s(formData.get('currency')) === 'bob' ? 'bob' : 'usd'
  const amount = n(formData.get('amount'))
  if (amount == null || amount <= 0) {
    return { error: 'El monto debe ser mayor a cero' }
  }
  const exchangeRateApplied = n(formData.get('exchange_rate_applied'))
  if (
    currency === 'bob' &&
    (exchangeRateApplied == null || exchangeRateApplied <= 0)
  ) {
    return {
      error: 'El tipo de cambio aplicado es obligatorio en gastos en BOB',
    }
  }

  return {
    expense_category_id: expenseCategoryId,
    kind,
    contact_company_id: kind === 'external' ? contactCompanyId : null,
    currency,
    amount,
    exchange_rate_applied: currency === 'bob' ? exchangeRateApplied : null,
    expense_date:
      s(formData.get('expense_date')) ?? new Date().toISOString().slice(0, 10),
    notes: s(formData.get('notes')),
  }
}

export async function addVehicleExpense(
  vehicleId: string,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = parseExpenseFields(formData)
  if ('error' in parsed) {
    return parsed
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase.from('vehicle_expenses').insert({
    vehicle_id: vehicleId,
    ...parsed,
    created_by: user.id,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

export async function updateVehicleExpense(
  vehicleId: string,
  expenseId: string,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = parseExpenseFields(formData)
  if ('error' in parsed) {
    return parsed
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase
    .from('vehicle_expenses')
    .update({ ...parsed, updated_by: user.id })
    .eq('id', expenseId)
    .eq('vehicle_id', vehicleId)
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}

export async function deleteVehicleExpense(
  vehicleId: string,
  expenseId: string,
): Promise<ActionResult> {
  const supabase = await createClient()

  // Soft delete vía RPC SECURITY DEFINER (20260828070000): la policy de
  // SELECT de vehicle_expenses exige deleted_at IS NULL y Postgres la aplica
  // también a la fila nueva de un UPDATE, así que un `.update()` directo
  // como authenticated viola RLS siempre, sin importar el WITH CHECK propio
  // de "vehicle_expenses: editar".
  const { error } = await supabase.rpc('delete_vehicle_expense', {
    p_vehicle_id: vehicleId,
    p_expense_id: expenseId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(`/vehiculos/usa/${vehicleId}`)
  return { ok: true }
}
