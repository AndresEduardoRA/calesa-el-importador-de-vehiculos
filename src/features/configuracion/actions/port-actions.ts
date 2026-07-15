'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/features/auth/lib/auth'
import type { Json } from '@/types/database'

type PortPayload = {
  name: string
  code?: string | null
  country?: string | null
  city?: string | null
  address?: string | null
  latitude: number
  longitude: number
  area?: Json | null
  is_available?: boolean
  color?: string
  notes?: string | null
}

export async function createPort(payload: PortPayload) {
  const profile = await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { error } = await supabase.from('ports').insert({
    ...payload,
    created_by: profile.id,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion')
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function updatePort(id: string, payload: Partial<PortPayload>) {
  const profile = await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { error } = await supabase
    .from('ports')
    .update({
      ...payload,
      updated_by: profile.id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion')
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function deletePort(id: string) {
  await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { error } = await supabase.from('ports').delete().eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion')
  revalidatePath('/dashboard')
  return { ok: true }
}

export async function togglePortAvailability(id: string, isAvailable: boolean) {
  const profile = await requireRole('admin', 'owner')
  const supabase = await createClient()

  const { error } = await supabase
    .from('ports')
    .update({
      is_available: isAvailable,
      updated_by: profile.id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion')
  revalidatePath('/dashboard')
  return { ok: true }
}
