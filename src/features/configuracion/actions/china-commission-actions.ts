'use server'

import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import type { ChinaCommissionRateInput } from '@/features/configuracion/types'

// Comisiones China: se editan desde el modal de comisión del cotizador
// (`ChinaCommissionModal`), no desde el panel de configuración — mismo
// criterio que las ayudas de impuestos (`tax-actions.ts`).

export async function createChinaCommissionRate(
  input: ChinaCommissionRateInput,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)

  const { error } = await supabase.from('china_commission_rates').insert({
    category: input.category,
    venta: input.venta,
    transporte: input.transporte,
    grua: input.grua,
    sort_order: input.sort_order,
    created_by: user?.id ?? null,
  })
  if (error) {
    if (error.code === '23505') {
      return { error: 'Ya existe una categoría con ese nombre.' }
    }
    return { error: error.message }
  }
  return { ok: true }
}

export async function updateChinaCommissionRate(
  id: string,
  input: ChinaCommissionRateInput,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)

  const { error } = await supabase
    .from('china_commission_rates')
    .update({
      category: input.category,
      venta: input.venta,
      transporte: input.transporte,
      grua: input.grua,
      sort_order: input.sort_order,
      is_active: input.is_active ?? true,
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    if (error.code === '23505') {
      return { error: 'Ya existe una categoría con ese nombre.' }
    }
    return { error: error.message }
  }
  return { ok: true }
}

export async function deleteChinaCommissionRate(id: string) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from('china_commission_rates')
    .delete()
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}
