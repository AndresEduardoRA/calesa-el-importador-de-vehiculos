import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getOfferingFlows } from '@/features/configuracion/queries/flow-offer-impact'
import type { ContactCategory, ContactCompany } from '@/types/database'

export interface EmpresaPersonSummary {
  id: string
  full_name: string
  position: string | null
  phone: string | null
}

export interface EmpresaWithCategories extends ContactCompany {
  categoryIds: string[]
  personCount: number
  people: EmpresaPersonSummary[]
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
    // Trae nombre/puesto/teléfono, no solo el id: la ficha siempre visible de
    // `1b` muestra el panel de encargados a partir de este payload (sin un
    // fetch propio por empresa seleccionada). Mismo orden que
    // `queries/personas.ts#getContactPeople`.
    supabase
      .from('contact_people')
      .select('id, company_id, full_name, position, phone')
      .order('sort_order', { ascending: true })
      .order('full_name', { ascending: true })
      .returns<(EmpresaPersonSummary & { company_id: string })[]>(),
  ])

  const categoryIdsByCompany = new Map<string, string[]>()
  for (const link of links ?? []) {
    const list = categoryIdsByCompany.get(link.company_id) ?? []
    list.push(link.category_id)
    categoryIdsByCompany.set(link.company_id, list)
  }

  const peopleByCompany = new Map<string, EmpresaPersonSummary[]>()
  for (const { company_id, ...person } of people ?? []) {
    const list = peopleByCompany.get(company_id) ?? []
    list.push(person)
    peopleByCompany.set(company_id, list)
  }

  return {
    empresas: (empresas ?? []).map((e) => ({
      ...e,
      categoryIds: categoryIdsByCompany.get(e.id) ?? [],
      personCount: peopleByCompany.get(e.id)?.length ?? 0,
      people: peopleByCompany.get(e.id) ?? [],
    })),
    categorias: categorias ?? [],
  }
}

export interface ContactCompanyUsage {
  vehicleExpenses: number
  vehicleTransport: number
  /** Repuestos que la nombran como proveedor, bodega, transportista, naviera o taller. */
  partItems: number
  /**
   * Compras de repuestos que la tienen de proveedor (B8). **Frenan el borrado**: la
   * FK es RESTRICT, para que el historial de compras no pierda a quién se le compró.
   * Es sólo una CUENTA (la RPC `part_company_purchase_count`), nunca un monto: quien
   * borra empresas (admin/owner) puede no tener `parts.cost.read`.
   */
  partPurchases: number
  /**
   * Cotizaciones de repuestos que la tienen de bodega de origen. La FK es SET NULL (como
   * la de `part_items`): borrar la empresa deja esas cotizaciones con la bodega sin
   * elegir, y se avisa antes. Lo cuenta la RLS de `part_quotes` (parts.quote.write o
   * parts.cost.read): quien no la tenga ve 0; el borrado no se frena.
   */
  partQuotes: number
  /**
   * En cuántos flujos se **ofrece** como naviera (la oferta de transporte de cada
   * flujo, docs/flujos-por-origen.md §5.2): los que la tienen en su lista y los que
   * comparten la oferta con alguno de ellos. La FK es CASCADE: borrar la empresa la
   * saca de esa oferta, y si era la única de una lista, ese selector vuelve a
   * ofrecer todas las navieras. No frena el borrado, se avisa.
   */
  flowOffers: number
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

  const [
    vehicleExpenses,
    vehicleTransport,
    partItems,
    partPurchases,
    partQuotes,
    offeringFlows,
    contactPeople,
  ] = await Promise.all([
    supabase
      .from('vehicle_expenses')
      .select('id', { count: 'exact' })
      .limit(0)
      .eq('contact_company_id', companyId)
      .is('deleted_at', null),
    supabase
      .from('vehicle_transport')
      .select('vehicle_id', { count: 'exact' })
      .limit(0)
      .eq('carrier_company_id', companyId),
    // Las cinco FK de part_items hacia empresas son ON DELETE SET NULL. Lo
    // cuenta la RLS de part_items: quien no tenga parts.project.read ve 0
    // (como vehicle_transport con logistics.read.all); el borrado no se frena.
    supabase
      .from('part_items')
      .select('id', { count: 'exact' })
      .limit(0)
      .or(
        [
          'supplier_company_id',
          'us_warehouse_company_id',
          'courier_company_id',
          'carrier_company_id',
          'workshop_company_id',
        ]
          .map((column) => `${column}.eq.${companyId}`)
          .join(','),
      ),
    // Sólo la cuenta, por una RPC DEFINER con el gate de la empresa: leer
    // `part_purchases` pide parts.cost.read y el admin no la tiene.
    supabase.rpc('part_company_purchase_count', { p_company_id: companyId }),
    supabase
      .from('part_quotes')
      .select('id', { count: 'exact' })
      .limit(0)
      .eq('warehouse_company_id', companyId),
    getOfferingFlows({ company: companyId }),
    supabase
      .from('contact_people')
      .select('id', { count: 'exact' })
      .limit(0)
      .eq('company_id', companyId),
  ])

  return {
    vehicleExpenses: vehicleExpenses.count ?? 0,
    vehicleTransport: vehicleTransport.count ?? 0,
    partItems: partItems.count ?? 0,
    partPurchases:
      typeof partPurchases.data === 'number' ? partPurchases.data : 0,
    partQuotes: partQuotes.count ?? 0,
    flowOffers: offeringFlows.length,
    contactPeople: contactPeople.count ?? 0,
  }
}
