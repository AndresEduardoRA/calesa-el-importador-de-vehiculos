import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { DocumentType, ExpenseCategory } from '@/types/database'

export interface LogisticsCatalogs {
  documentTypes: DocumentType[]
  expenseCategories: ExpenseCategory[]
  contactCompanies: { id: string; name: string }[]
}

/**
 * Catálogos activos compartidos por las superficies de logística
 * (documento común y prorrateo de flete en embarques; el mismo catálogo que
 * ya usa `getVehicleLogisticsData` para la ficha del vehículo).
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
    contactCompanies: contactCompanies ?? [],
  }
}
