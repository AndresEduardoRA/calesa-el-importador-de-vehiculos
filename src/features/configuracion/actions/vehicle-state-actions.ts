'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { num, s } from './form-helpers'

const stateTable = () => 'vehicle_states' as const
const transTable = () => 'vehicle_state_transitions' as const

export async function createState(formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase.from(stateTable()).insert({
    name: s(formData.get('name')) ?? '',
    color: s(formData.get('color')) ?? '#6b7280',
    description: s(formData.get('description')),
    is_initial: formData.get('is_initial') === 'on',
    is_final: formData.get('is_final') === 'on',
    sort_order: num(formData.get('sort_order')),
    created_by: user.id,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion/flujos')
  return { ok: true }
}

export async function updateState(
  id: string,
  patch: {
    name?: string
    color?: string
    is_initial?: boolean
    is_final?: boolean
    sort_order?: number
  },
) {
  const supabase = await createClient()
  const { error } = await supabase.from(stateTable()).update(patch).eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion/flujos')
  return { ok: true }
}

export async function addTransition(fromStateId: string, toStateId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { error } = await supabase.from(transTable()).insert({
    from_state_id: fromStateId,
    to_state_id: toStateId,
    created_by: user.id,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion/flujos')
  return { ok: true }
}

export async function removeTransition(id: string) {
  const supabase = await createClient()
  const { error } = await supabase.from(transTable()).delete().eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion/flujos')
  return { ok: true }
}
