'use server'

import { searchProfiles } from '@/features/contactos/queries/profiles-search'

export async function searchContactProfiles(query: string, offset: number) {
  const clean = query.trim()
  return searchProfiles(clean, offset)
}
