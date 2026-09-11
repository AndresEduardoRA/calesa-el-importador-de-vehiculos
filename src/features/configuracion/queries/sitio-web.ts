import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { AppSettings, WebSettings } from '@/types/database'

export interface SitioWebData {
  /** `null` = la fila `id = 1` no existe. */
  webSettings: WebSettings | null
  /** Referencia de sólo lectura: los mismos datos en `app_settings`, para
   * comprobantes. `null` si tampoco existe esa fila. */
  companyReference: Pick<
    AppSettings,
    'company_legal_name' | 'company_tax_id'
  > | null
}

export async function getSitioWebData(): Promise<SitioWebData> {
  const supabase = await createClient()

  const [{ data: webSettings }, { data: companyReference }] = await Promise.all(
    [
      supabase
        .from('web_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle<WebSettings>(),
      supabase
        .from('app_settings')
        .select('company_legal_name, company_tax_id')
        .eq('id', 1)
        .maybeSingle(),
    ],
  )

  return {
    webSettings: webSettings ?? null,
    companyReference: companyReference ?? null,
  }
}
