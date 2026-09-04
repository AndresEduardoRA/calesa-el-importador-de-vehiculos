'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  getContactPeople,
  type ContactPersonWithProfile,
} from '@/features/contactos/queries/personas'
import type { ContactCompanyRelation } from '@/types/database'
import { s } from './form-helpers'

const CONTACTOS_PATH = '/configuracion/contactos'

export interface PersonaActionResult {
  ok?: boolean
  error?: string
  personaId?: string
}

export interface PersonasListResult {
  ok?: boolean
  error?: string
  personas?: ContactPersonWithProfile[]
}

function readPersonaFields(formData: FormData) {
  return {
    fullName: s(formData.get('full_name')),
    position: s(formData.get('position')),
    relation: s(formData.get('relation')) as ContactCompanyRelation | null,
    phone: s(formData.get('phone')),
    email: s(formData.get('email')),
    // Sin UNIQUE en profile_id: vincular el mismo usuario a más de una
    // persona se deja pasar a propósito, no hay nada que validar acá.
    profileId: s(formData.get('profile_id')),
    notes: s(formData.get('notes')),
  }
}

export async function fetchPersonas(
  companyId: string,
): Promise<PersonasListResult> {
  try {
    const personas = await getContactPeople(companyId)
    return { ok: true, personas }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Error desconocido' }
  }
}

export async function createPersona(
  companyId: string,
  formData: FormData,
): Promise<PersonaActionResult> {
  const supabase = await createClient()
  const fields = readPersonaFields(formData)
  if (!fields.fullName) {
    return { error: 'El nombre completo es obligatorio' }
  }

  const { data, error } = await supabase
    .from('contact_people')
    .insert({
      company_id: companyId,
      full_name: fields.fullName,
      position: fields.position,
      relation: fields.relation,
      phone: fields.phone,
      email: fields.email,
      profile_id: fields.profileId,
      notes: fields.notes,
    })
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }

  revalidatePath(CONTACTOS_PATH)
  return { ok: true, personaId: data.id as string }
}

export async function updatePersona(
  id: string,
  formData: FormData,
): Promise<PersonaActionResult> {
  const supabase = await createClient()
  const fields = readPersonaFields(formData)
  if (!fields.fullName) {
    return { error: 'El nombre completo es obligatorio' }
  }

  const { error } = await supabase
    .from('contact_people')
    .update({
      full_name: fields.fullName,
      position: fields.position,
      relation: fields.relation,
      phone: fields.phone,
      email: fields.email,
      profile_id: fields.profileId,
      notes: fields.notes,
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }

  revalidatePath(CONTACTOS_PATH)
  return { ok: true, personaId: id }
}

export async function deletePersona(id: string): Promise<PersonaActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.from('contact_people').delete().eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath(CONTACTOS_PATH)
  return { ok: true }
}
