import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getAppSettingsRow } from '@/lib/app-settings'
import type { AppSettings, WebSettings } from '@/types/database'

export interface SitioWebData {
  /** `null` = no se pudo traer la fila — por `loadError`, o porque `id = 1`
   * de verdad no existe (`loadError == null` en ese caso). */
  webSettings: WebSettings | null
  /** Referencia de sólo lectura: los mismos datos en `app_settings`, para
   * comprobantes. `null` si tampoco existe esa fila (no se distingue de un
   * error de lectura: es sólo una referencia, no bloquea la pantalla). */
  companyReference: Pick<
    AppSettings,
    'company_legal_name' | 'company_tax_id'
  > | null
  /** Mensaje del error de lectura de `web_settings`, si lo hubo. `null`
   * cuando la consulta funcionó (haya o no traído fila). */
  loadError: string | null
}

export async function getSitioWebData(): Promise<SitioWebData> {
  const supabase = await createClient()

  const [{ data: webSettings, error }, { data: companyReference }] =
    await Promise.all([
      supabase
        .from('web_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle<WebSettings>(),
      getAppSettingsRow(),
    ])

  return {
    webSettings: webSettings ?? null,
    companyReference: companyReference
      ? {
          company_legal_name: companyReference.company_legal_name,
          company_tax_id: companyReference.company_tax_id,
        }
      : null,
    loadError: error?.message ?? null,
  }
}
