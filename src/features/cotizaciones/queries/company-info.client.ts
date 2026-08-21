import { createClient } from '@/lib/supabase/client'

/** Datos del emisor que se imprimen en la cabecera del comprobante. */
export interface CompanyInfo {
  legalName: string | null
  taxId: string | null
  address: string | null
  phone: string | null
}

/**
 * Datos del negocio, desde el browser.
 *
 * El drawer es un Client Component y **no recibe `app_settings`** — el listado
 * sólo le baja el `QuoteDetail`. Pedirlos por props obligaría a cargar la
 * configuración entera en cada render del listado, para algo que hace falta
 * sólo al abrir la vista previa de un comprobante.
 *
 * Se piden las 4 columnas y ninguna más: `app_settings` tiene 45, y traerlas
 * todas al cliente sería filtrar las constantes de costo del cotizador sin
 * necesidad. La policy de lectura es `USING (true)` para autenticado.
 */
export async function fetchCompanyInfo(): Promise<CompanyInfo> {
  const supabase = createClient()
  const { data } = await supabase
    .from('app_settings')
    .select(
      'company_legal_name, company_tax_id, company_address, company_phone',
    )
    .eq('id', 1)
    .maybeSingle()

  return {
    legalName: data?.company_legal_name ?? null,
    taxId: data?.company_tax_id ?? null,
    address: data?.company_address ?? null,
    phone: data?.company_phone ?? null,
  }
}
