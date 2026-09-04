import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ContactPerson } from '@/types/database'

export interface ContactPersonWithProfile extends ContactPerson {
  profile: { id: string; full_name: string; role: string } | null
}

export async function getContactPeople(
  companyId: string,
): Promise<ContactPersonWithProfile[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('contact_people')
    .select('*, profile:profiles(id, full_name, role)')
    .eq('company_id', companyId)
    .order('sort_order', { ascending: true })
    .order('full_name', { ascending: true })
    .returns<ContactPersonWithProfile[]>()
  return data ?? []
}
