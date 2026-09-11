import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { WebFaq } from '@/types/database'

export interface WebFaqsData {
  faqs: WebFaq[]
  loadError: string | null
}

export async function getWebFaqs(): Promise<WebFaqsData> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('web_faqs')
    .select('*')
    .order('sort_order', { ascending: true })

  return {
    faqs: data ?? [],
    loadError: error?.message ?? null,
  }
}
