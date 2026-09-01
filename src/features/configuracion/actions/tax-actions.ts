'use server'

import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import type {
  TaxIceBracketInput,
  TaxVehicleTypeInput,
} from '@/features/configuracion/types'

// ── Ayudas del cotizador: impuestos por tipo de vehículo ───────────────────
//
// Se editan desde el modal de referencia de impuestos del cotizador
// (`TaxModal`), no desde el panel de configuración.

export async function createTaxVehicleType(input: TaxVehicleTypeInput) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { error } = await supabase.from('tax_vehicle_types').insert({
    label: input.label,
    ga: input.ga,
    iva: input.iva,
    ice: input.ice,
    sort_order: input.sort_order,
    body_styles: input.body_styles,
    fuel_types: input.fuel_types,
    created_by: user?.id ?? null,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function updateTaxVehicleType(
  id: string,
  input: TaxVehicleTypeInput,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { error } = await supabase
    .from('tax_vehicle_types')
    .update({
      label: input.label,
      ga: input.ga,
      iva: input.iva,
      ice: input.ice,
      sort_order: input.sort_order,
      is_active: input.is_active ?? true,
      body_styles: input.body_styles,
      fuel_types: input.fuel_types,
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function deleteTaxVehicleType(id: string) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from('tax_vehicle_types')
    .delete()
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

// ── Ayudas del cotizador: ICE por año y cilindrada ─────────────────────────

export async function createTaxIceBracket(input: TaxIceBracketInput) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { error } = await supabase.from('tax_ice_brackets').insert({
    year_offset: input.year_offset,
    displacement: input.displacement,
    ice: input.ice,
    sort_order: input.sort_order,
    created_by: user?.id ?? null,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function updateTaxIceBracket(
  id: string,
  input: TaxIceBracketInput,
) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { error } = await supabase
    .from('tax_ice_brackets')
    .update({
      year_offset: input.year_offset,
      displacement: input.displacement,
      ice: input.ice,
      sort_order: input.sort_order,
      is_active: input.is_active ?? true,
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function deleteTaxIceBracket(id: string) {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from('tax_ice_brackets')
    .delete()
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}
