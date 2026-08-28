'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'

export interface LeadOriginActionResult {
  ok?: boolean
  error?: string
  /** Solo en `createLeadOrigin`, cuando la clave ya existe pero archivada. */
  archivedId?: string
}

export interface CreateLeadOriginInput {
  key: string
  label: string
  color: string
  icon_name: string
  sort_order: number
}

export type UpdateLeadOriginInput = Partial<
  Omit<CreateLeadOriginInput, 'key'> & { is_active: boolean }
>

/**
 * Alta de origen. Busca la clave antes de insertar para distinguir "ya
 * existe activo" (duplicado real) de "ya existe archivado" (el llamador debe
 * ofrecer reactivar en vez de repetir el error) — la UNIQUE de `key` sola no
 * alcanza a dar ese matiz. El `catch` de `23505` es solo un respaldo ante una
 * carrera entre el chequeo y el insert.
 */
export async function createLeadOrigin(
  input: CreateLeadOriginInput,
): Promise<LeadOriginActionResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }
  const supabase = await createClient()

  const { data: existing } = await supabase
    .from('lead_origins')
    .select('id, is_active')
    .eq('key', input.key)
    .maybeSingle()

  if (existing) {
    if (existing.is_active) {
      return { error: 'Ya existe un origen con esa clave.' }
    }
    return {
      error: 'Ya existe un origen con esa clave, pero está archivado.',
      archivedId: existing.id,
    }
  }

  const { error } = await supabase.from('lead_origins').insert({
    key: input.key,
    label: input.label,
    color: input.color,
    icon_name: input.icon_name,
    sort_order: input.sort_order,
  })
  if (error) {
    if (error.code === '23505') {
      return { error: 'Ya existe un origen con esa clave.' }
    }
    return { error: error.message }
  }
  revalidatePath('/leads')
  return { ok: true }
}

/**
 * Nunca acepta `key` (ver `UpdateLeadOriginInput`): la clave es inmutable una
 * vez creada, reforzado en dos capas — acá TS no la ofrece, y aunque igual
 * llegara, `lead_origins_guard()` la rechaza en la base.
 */
export async function updateLeadOrigin(
  id: string,
  patch: UpdateLeadOriginInput,
): Promise<LeadOriginActionResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }
  const supabase = await createClient()

  const { error } = await supabase
    .from('lead_origins')
    .update(patch)
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/leads')
  return { ok: true }
}

/** Swap de `sort_order` entre dos filas — mismo criterio que `pipeline-config.tsx`. */
export async function reorderLeadOrigins(
  aId: string,
  aOrder: number,
  bId: string,
  bOrder: number,
): Promise<LeadOriginActionResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }
  const supabase = await createClient()

  const [resA, resB] = await Promise.all([
    supabase.from('lead_origins').update({ sort_order: bOrder }).eq('id', aId),
    supabase.from('lead_origins').update({ sort_order: aOrder }).eq('id', bId),
  ])
  const firstError = resA.error ?? resB.error
  if (firstError) {
    return { error: firstError.message }
  }
  revalidatePath('/leads')
  return { ok: true }
}

/**
 * Borrado real (no archivado). La FK `leads_origin_fkey` es `ON DELETE
 * RESTRICT`: si algún lead lo usa, la base rechaza el borrado con `23503` —
 * acá solo se traduce a un mensaje que sugiere archivar, calco de
 * `deleteCategory` en `catalog-actions.ts`.
 */
export async function deleteLeadOrigin(
  id: string,
): Promise<LeadOriginActionResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }
  const supabase = await createClient()

  const { error } = await supabase.from('lead_origins').delete().eq('id', id)
  if (error) {
    if (error.code === '23503') {
      return {
        error:
          'No se puede borrar: hay leads con este origen. Archivalo en cambio.',
      }
    }
    return { error: error.message }
  }
  revalidatePath('/leads')
  return { ok: true }
}
