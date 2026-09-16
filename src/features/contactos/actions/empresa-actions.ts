'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  getContactCompanyUsage,
  type ContactCompanyUsage,
} from '@/features/contactos/queries/empresas'
import type {
  ContactCompanyRelation,
  ContactCompanyVisibility,
} from '@/types/database'
import { s } from './form-helpers'

const CONTACTOS_PATH = '/configuracion/contactos'

export interface EmpresaActionResult {
  ok?: boolean
  error?: string
  empresaId?: string
}

export interface EmpresaUsageResult {
  ok?: boolean
  error?: string
  usage?: ContactCompanyUsage
}

function readEmpresaFields(formData: FormData) {
  return {
    name: s(formData.get('name')),
    relation: s(formData.get('relation')) as ContactCompanyRelation | null,
    city: s(formData.get('city')),
    country: s(formData.get('country')) ?? 'Bolivia',
    address: s(formData.get('address')),
    phone: s(formData.get('phone')),
    email: s(formData.get('email')),
    notes: s(formData.get('notes')),
    visibility: (s(formData.get('visibility')) ??
      'private') as ContactCompanyVisibility,
    categoryIds: formData.getAll('category_ids').map(String),
  }
}

/** Wrapper server-side para pedir los conteos de uso on-demand desde el cliente. */
export async function fetchEmpresaUsage(
  companyId: string,
): Promise<EmpresaUsageResult> {
  try {
    const usage = await getContactCompanyUsage(companyId)
    return { ok: true, usage }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Error desconocido' }
  }
}

export async function createEmpresa(
  formData: FormData,
): Promise<EmpresaActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const fields = readEmpresaFields(formData)
  if (!fields.name) {
    return { error: 'El nombre es obligatorio' }
  }

  const { data, error } = await supabase
    .from('contact_companies')
    .insert({
      name: fields.name,
      relation: fields.relation,
      city: fields.city,
      country: fields.country,
      address: fields.address,
      phone: fields.phone,
      email: fields.email,
      notes: fields.notes,
      visibility: fields.visibility,
      owner_id: user.id,
    })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }
  const empresaId = data.id as string

  if (fields.categoryIds.length > 0) {
    const { error: catError } = await supabase
      .from('contact_company_categories')
      .insert(
        fields.categoryIds.map((categoryId) => ({
          company_id: empresaId,
          category_id: categoryId,
        })),
      )
    if (catError) {
      return { error: catError.message, empresaId }
    }
  }

  revalidatePath(CONTACTOS_PATH)
  return { ok: true, empresaId }
}

export async function updateEmpresa(
  id: string,
  formData: FormData,
): Promise<EmpresaActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const fields = readEmpresaFields(formData)
  if (!fields.name) {
    return { error: 'El nombre es obligatorio' }
  }

  const { error } = await supabase
    .from('contact_companies')
    .update({
      name: fields.name,
      relation: fields.relation,
      city: fields.city,
      country: fields.country,
      address: fields.address,
      phone: fields.phone,
      email: fields.email,
      notes: fields.notes,
      visibility: fields.visibility,
      updated_by: user.id,
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }

  const { data: currentLinks, error: readError } = await supabase
    .from('contact_company_categories')
    .select('category_id')
    .eq('company_id', id)
  if (readError) {
    return {
      error: `La empresa se guardó, pero no se pudieron leer sus categorías: ${readError.message}`,
      empresaId: id,
    }
  }

  const current = new Set((currentLinks ?? []).map((l) => l.category_id))
  const next = new Set(fields.categoryIds)
  const toRemove = [...current].filter((catId) => !next.has(catId))
  const toAdd = [...next].filter((catId) => !current.has(catId))

  if (toRemove.length > 0) {
    const { error: delError } = await supabase
      .from('contact_company_categories')
      .delete()
      .eq('company_id', id)
      .in('category_id', toRemove)
    if (delError) {
      return {
        error: `La empresa se guardó, pero las categorías no se pudieron actualizar: ${delError.message}`,
        empresaId: id,
      }
    }
  }
  if (toAdd.length > 0) {
    const { error: addError } = await supabase
      .from('contact_company_categories')
      .insert(
        toAdd.map((categoryId) => ({
          company_id: id,
          category_id: categoryId,
        })),
      )
    if (addError) {
      return {
        error: `La empresa se guardó, pero las categorías no se pudieron actualizar: ${addError.message}`,
        empresaId: id,
      }
    }
  }

  revalidatePath(CONTACTOS_PATH)
  return { ok: true, empresaId: id }
}

/** Cambia solo `visibility` — el menú "…" de la ficha no reenvía el resto de los campos. */
export async function toggleEmpresaVisibility(
  id: string,
  visibility: ContactCompanyVisibility,
): Promise<EmpresaActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase
    .from('contact_companies')
    .update({ visibility, updated_by: user.id })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }

  revalidatePath(CONTACTOS_PATH)
  return { ok: true, empresaId: id }
}

export async function deleteEmpresa(id: string): Promise<EmpresaActionResult> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('contact_companies')
    .delete()
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath(CONTACTOS_PATH)
  return { ok: true }
}
