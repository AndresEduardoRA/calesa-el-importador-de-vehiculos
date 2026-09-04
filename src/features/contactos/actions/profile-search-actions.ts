'use server'

import { searchProfiles } from '@/features/contactos/queries/profiles-search'

export async function searchContactProfiles(query: string, offset: number) {
  const clean = query.trim()
  if (clean.length < 2) {
    return { items: [], hasMore: false }
  }
  return searchProfiles(clean, offset)
}
