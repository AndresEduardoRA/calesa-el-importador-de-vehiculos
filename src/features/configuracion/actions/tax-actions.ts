'use server'

import { createClient } from '@/lib/supabase/server'
import { num, s } from './form-helpers'

// ── Ayudas estáticas: impuestos por tipo de vehículo ──────────────────────

export async function createTaxVehicleType(formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const iceRaw = s(formData.get('ice'))
  const { error } = await supabase.from('tax_vehicle_types').insert({
    label: s(formData.get('label')) ?? '',
    ga: num(formData.get('ga')),
    iva: num(formData.get('iva')),
    ice: iceRaw != null ? Number(iceRaw) : null,
    sort_order: num(formData.get('sort_order')),
    created_by: user.id,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function updateTaxVehicleType(id: string, formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const iceRaw = s(formData.get('ice'))
  const { error } = await supabase
    .from('tax_vehicle_types')
    .update({
      label: s(formData.get('label')) ?? '',
      ga: num(formData.get('ga')),
      iva: num(formData.get('iva')),
      ice: iceRaw != null ? Number(iceRaw) : null,
      sort_order: num(formData.get('sort_order')),
      is_active: formData.get('is_active') === 'on',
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

// ── Ayudas estáticas: ICE por año y cilindrada ─────────────────────────────

export async function createTaxIceBracket(formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase.from('tax_ice_brackets').insert({
    year_offset: num(formData.get('year_offset')),
    displacement: s(formData.get('displacement')) ?? '',
    ice: num(formData.get('ice')),
    sort_order: num(formData.get('sort_order')),
    created_by: user.id,
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}

export async function updateTaxIceBracket(id: string, formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { error } = await supabase
    .from('tax_ice_brackets')
    .update({
      year_offset: num(formData.get('year_offset')),
      displacement: s(formData.get('displacement')) ?? '',
      ice: num(formData.get('ice')),
      sort_order: num(formData.get('sort_order')),
      is_active: formData.get('is_active') === 'on',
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
