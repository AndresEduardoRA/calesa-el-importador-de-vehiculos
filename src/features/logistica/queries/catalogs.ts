import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { DocumentType, ExpenseCategory } from '@/types/database'
import { getLogisticsPermissions } from './logistics-permissions'

export interface LogisticsCatalogs {
  documentTypes: DocumentType[]
  expenseCategories: ExpenseCategory[]
  contactCompanies: { id: string; name: string }[]
}

/**
 * Catálogos activos compartidos por las superficies de logística
 * (documento común y prorrateo de flete en embarques; el mismo catálogo que
 * ya usa `getVehicleLogisticsData` para la ficha del vehículo).
 *
 * **Contactos.** `contact_companies` se lee por ROL (dueño y admin), y desde
 * que la sección se abre por clave (H11) un rol adicional con la clave de
 * escribir una DUI o un gasto entra y veía el desplegable vacío. Si la lectura
 * directa no trae nada, se pide `logistics_contact_options()` (sólo id y
 * nombre de las compartidas, con `customs.write` o `expense.write`); dueño y
 * admin siguen leyendo la tabla, con sus contactos privados incluidos.
 */
export async function getLogisticsCatalogs(): Promise<LogisticsCatalogs> {
  const supabase = await createClient()
  const [
    { data: documentTypes },
    { data: expenseCategories },
    { data: contactCompanies },
  ] = await Promise.all([
    supabase
      .from('document_types')
      .select('*')
      .eq('is_active', true)
      .order('sort_order')
      .returns<DocumentType[]>(),
    supabase
      .from('expense_categories')
      .select('*')
      .eq('is_active', true)
      .order('sort_order')
      .returns<ExpenseCategory[]>(),
    supabase.from('contact_companies').select('id, name').order('name'),
  ])
  return {
    documentTypes: documentTypes ?? [],
    expenseCategories: expenseCategories ?? [],
    contactCompanies: await withContactOptionsFallback(contactCompanies ?? []),
  }
}

/**
 * Las empresas para elegir en un formulario de logística: las que la RLS ya
 * dio (dueño y admin) o, si no dio ninguna, las que ofrece
 * `logistics_contact_options()` a quien tiene la clave de escribir.
 */
export async function withContactOptionsFallback(
  direct: { id: string; name: string }[],
): Promise<{ id: string; name: string }[]> {
  if (direct.length > 0) {
    return direct
  }
  const permissions = await getLogisticsPermissions()
  if (!permissions.canWriteCustoms && !permissions.canWriteExpenses) {
    return direct
  }
  const supabase = await createClient()
  const { data } = await supabase.rpc('logistics_contact_options')
  return data ?? []
}

/**
 * El nombre de las empresas de `ids` que figuran en algo que quien mira ve
 * (despachante de una DUI, proveedor de un gasto, naviera de un transporte),
 * para completar lo que la lectura directa de `contact_companies` (por rol)
 * dejó en `null`. Sin ids, no consulta.
 */
export async function getLogisticsContactNames(
  ids: readonly string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) {
    return new Map()
  }
  const supabase = await createClient()
  const { data } = await supabase.rpc('logistics_contact_names', {
    p_ids: unique,
  })
  return new Map((data ?? []).map((c) => [c.id, c.name]))
}
