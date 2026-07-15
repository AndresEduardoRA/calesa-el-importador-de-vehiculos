'use server'

import { createClient } from '@/lib/supabase/server'
import { requireRole } from '@/features/auth/lib/auth'

export async function updateDollarRates(formData: FormData) {
  await requireRole('admin', 'owner')
  const supabase = await createClient()

  const official = Number(formData.get('quote_official_dollar'))
  const blue = Number(formData.get('quote_blue_dollar'))

  if (!Number.isFinite(official) || official <= 0) {
    return { error: 'Dólar oficial inválido' }
  }
  if (!Number.isFinite(blue) || blue <= 0) {
    return { error: 'Dólar paralelo inválido' }
  }

  const { error } = await supabase.rpc('update_quote_constants', {
    p_constants: { quote_official_dollar: official, quote_blue_dollar: blue },
  })
  if (error) {
    return { error: error.message }
  }
  return { ok: true }
}
