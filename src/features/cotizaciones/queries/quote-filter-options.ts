import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { Profile } from '@/types/database'

/** Techo de asesores listados en el panel (el catálogo real es mucho menor). */
const ADVISORS_LIMIT = 200

export interface QuoteFilterOptions {
  advisors: { id: string; name: string }[]
}

/**
 * Catálogos del panel de filtros de cotizaciones. Solo `profiles`: el resto de
 * los valores (estado, tipo, origen) son vocabularios cerrados de la app.
 *
 * Pasa por RLS: si el usuario no puede listar perfiles, el grupo "Asesor"
 * simplemente no se renderiza.
 */
export async function getQuoteFilterOptions(): Promise<QuoteFilterOptions> {
  const supabase = await createClient()

  const { data } = await supabase
    .from('profiles')
    .select('id, full_name, handle')
    .order('full_name')
    .limit(ADVISORS_LIMIT)
    .returns<Pick<Profile, 'id' | 'full_name' | 'handle'>[]>()

  return {
    advisors: (data ?? []).map((p) => ({
      id: p.id,
      name: p.full_name || p.handle || '—',
    })),
  }
}
