'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { Json } from '@/types/database'
import type { ChinaKind } from '@/features/cotizaciones/china/types'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import {
  computeChinaQuote,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'

export async function saveChinaQuote(
  inputs: ChinaInputs,
  links: {
    catalog_vehicle_id?: string | null
    lead_id?: string | null
    title?: string | null
    kind?: ChinaKind
    exchange_mode?: ExchangeMode | null
    show_bob?: boolean
  },
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  // Recalcula en el servidor (no confía en el cliente).
  const c = computeChinaQuote(inputs)

  const { error } = await supabase.from('quotes').insert({
    import_source: 'china',
    kind: links.kind ?? 'preliminary',
    catalog_vehicle_id: links.catalog_vehicle_id ?? null,
    lead_id: links.lead_id ?? null,
    title: links.title ?? null,
    exchange_mode: links.exchange_mode ?? null,
    show_bob: links.show_bob ?? false,
    fob_or_msrp: inputs.fob_or_msrp,
    transport: inputs.transport,
    blue_dollar: inputs.blue_dollar,
    official_dollar: inputs.official_dollar,
    computed_total_usd: c.total_usd,
    computed_total_bob: c.total_bob,
    computed_total_usd_blue: c.total_usd_blue,
    china_snapshot: c.snapshot as unknown as Json,
    created_by: user.id,
  })

  if (error) {
    return { error: error.message }
  }

  revalidatePath('/cotizaciones')
  redirect('/cotizaciones')
}
