import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { ContactCategory, ContactCompany } from '@/types/database'

export interface EmpresaWithCategories extends ContactCompany {
  categoryIds: string[]
  personCount: number
}

export interface EmpresasData {
  empresas: EmpresaWithCategories[]
  categorias: ContactCategory[]
}

/**
 * Trae todo lo que RLS deja ver (admin/owner: compartidas + propias), sin
 * acotar visibilidad en TypeScript — ese filtro es responsabilidad de la
 * policy, no de esta query (ver `lib/contactos-filters.ts`).
 */
export async function getEmpresasData(): Promise<EmpresasData> {
  const supabase = await createClient()

  const [
    { data: empresas },
    { data: categorias },
    { data: links },
    { data: people },
  ] = await Promise.all([
    supabase
      .from('contact_companies')
      .select('*')
      .order('name', { ascending: true })
      .returns<ContactCompany[]>(),
    // Trae activas e inactivas: este array también alimenta el lookup de
    // badges de una empresa ya guardada (nombre/color de sus categorías
    // asignadas), no solo los selectores — filtrar acá haría desaparecer
    // el badge de una empresa que tiene una categoría ya desactivada. Los
    // selectores (chips de filtro, formulario de empresa) filtran a
    // activas por su cuenta en `empresas-screen.tsx`.
    supabase
      .from('contact_categories')
      .select('*')
      .order('sort_order', { ascending: true })
      .returns<ContactCategory[]>(),
    supabase
      .from('contact_company_categories')
      .select('company_id, category_id'),
    supabase.from('contact_people').select('id, company_id'),
  ])

  const categoryIdsByCompany = new Map<string, string[]>()
  for (const link of links ?? []) {
    const list = categoryIdsByCompany.get(link.company_id) ?? []
    list.push(link.category_id)
    categoryIdsByCompany.set(link.company_id, list)
  }

  const personCountByCompany = new Map<string, number>()
  for (const person of people ?? []) {
    personCountByCompany.set(
      person.company_id,
      (personCountByCompany.get(person.company_id) ?? 0) + 1,
    )
  }

  return {
    empresas: (empresas ?? []).map((e) => ({
      ...e,
      categoryIds: categoryIdsByCompany.get(e.id) ?? [],
      personCount: personCountByCompany.get(e.id) ?? 0,
    })),
    categorias: categorias ?? [],
  }
}

export interface ContactCompanyUsage {
  customsDeclarations: number
  shipments: number
  vehicleExpenses: number
  contactPeople: number
}

/**
 * Conteo de referencias a una empresa. Única implementación, reusada tanto
 * por el tab "Usado en" del drawer como por el mensaje de confirmación de
 * borrado — no duplicar esta lógica en otro lado.
 */
export async function getContactCompanyUsage(
  companyId: string,
): Promise<ContactCompanyUsage> {
  const supabase = await createClient()

  const [customsDeclarations, shipments, vehicleExpenses, contactPeople] =
    await Promise.all([
      supabase
        .from('customs_declarations')
        .select('id', { count: 'exact', head: true })
        .eq('broker_company_id', companyId),
      supabase
        .from('shipments')
        .select('id', { count: 'exact', head: true })
        .eq('carrier_company_id', companyId),
      supabase
        .from('vehicle_expenses')
        .select('id', { count: 'exact', head: true })
        .eq('contact_company_id', companyId)
        .is('deleted_at', null),
      supabase
        .from('contact_people')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId),
    ])

  return {
    customsDeclarations: customsDeclarations.count ?? 0,
    shipments: shipments.count ?? 0,
    vehicleExpenses: vehicleExpenses.count ?? 0,
    contactPeople: contactPeople.count ?? 0,
  }
}
