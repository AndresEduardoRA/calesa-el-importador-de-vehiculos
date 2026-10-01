import 'server-only'
import { createClient } from '@/lib/supabase/server'
import {
  resolveContactOptionsByPurpose,
  type ContactCategoryPurposeKey,
  type ContactOptionsByPurpose,
} from '@/features/contactos/lib/contact-category-purpose'

/**
 * Las opciones de un selector por propósito («Se usa como», §3.3): la
 * categoría marcada con ese propósito (si la hay y está activa) acota a sus
 * empresas; si no, caen todas las compartidas. Punto de consumo pensado para
 * A4 (tarjeta «Transporte» de vehículos) — ver `resolveContactOptionsByPurpose`
 * para la regla pura.
 *
 * Lee `contact_categories`/`contact_companies`/`contact_company_categories`
 * directo (RLS: admin/owner). Un consumidor que necesite esto desde una
 * pantalla alcanzable por otros roles (p. ej. `/vehiculos/usa/[id]`, abierta
 * a cualquier perfil autenticado) va a necesitar una RPC `SECURITY DEFINER`
 * propia — el mismo motivo que ya llevó a `parts_contact_options` en el
 * diseño de repuestos (§3.4) — en vez de llamar a esta función tal cual.
 */
export async function getContactOptionsByPurpose(
  purpose: ContactCategoryPurposeKey,
): Promise<ContactOptionsByPurpose> {
  const supabase = await createClient()

  const [{ data: categories }, { data: companies }, { data: links }] =
    await Promise.all([
      supabase
        .from('contact_categories')
        .select('id, purpose_key, is_active')
        .returns<
          { id: string; purpose_key: string | null; is_active: boolean }[]
        >(),
      supabase
        .from('contact_companies')
        .select('id, name, visibility')
        .returns<{ id: string; name: string; visibility: string }[]>(),
      supabase
        .from('contact_company_categories')
        .select('company_id, category_id'),
    ])

  return resolveContactOptionsByPurpose({
    purpose,
    categories: categories ?? [],
    companies: companies ?? [],
    companyCategoryLinks: links ?? [],
  })
}
