/**
 * «Se usa como» (docs/repuestos-y-flujos.md §3.3): qué categoría de contactos
 * alimenta cada selector cableado por código (naviera, taller…). Los valores
 * son el vocabulario fijo — agregar uno nuevo es migración + CHECK de
 * `contact_categories_purpose_key_chk` + sumarlo acá, nunca una fila de
 * catálogo.
 */
export const CONTACT_CATEGORY_PURPOSE_VALUES = [
  'naviera',
  'taller',
  'proveedor_repuestos',
  'bodega_eeuu',
  'courier',
] as const

export type ContactCategoryPurposeKey =
  (typeof CONTACT_CATEGORY_PURPOSE_VALUES)[number]

export const CONTACT_CATEGORY_PURPOSE_LABEL: Record<
  ContactCategoryPurposeKey,
  string
> = {
  naviera: 'Naviera',
  taller: 'Taller',
  proveedor_repuestos: 'Proveedor de repuestos',
  bodega_eeuu: 'Bodega EEUU',
  courier: 'Courier',
}

export interface ContactOption {
  id: string
  name: string
}

export interface ContactOptionsByPurpose {
  options: ContactOption[]
  /**
   * `false` ⇒ ninguna categoría ACTIVA tiene este propósito marcado.
   * `options` cae a todas las empresas compartidas y quien arma el selector
   * debe mostrar el aviso de §3.3 («Marcá qué categoría son las navieras en
   * Contactos»). Una categoría jubilada con el propósito marcado cuenta como
   * "sin marcar" acá — ver docs/DECISIONES.md, 2026-10-01 — aunque la fila
   * siga reteniendo el valor en la base (nadie más puede tomarlo mientras
   * tanto).
   */
  hasMarkedCategory: boolean
}

interface PurposeCategory {
  id: string
  purpose_key: string | null
  is_active: boolean
}
interface PurposeCompany {
  id: string
  name: string
  visibility: string
}
interface CompanyCategoryLink {
  company_id: string
  category_id: string
}

function toOption(company: PurposeCompany): ContactOption {
  return { id: company.id, name: company.name }
}

function byName(a: ContactOption, b: ContactOption): number {
  return a.name.localeCompare(b.name)
}

/**
 * Resuelve las opciones de un selector por propósito. Siempre acota a
 * empresas **compartidas** (§3.4: lo mismo que haría una RPC de repuestos) —
 * una empresa privada no aparece ni siquiera si está vinculada a la
 * categoría marcada. Pura: no hace I/O, así que un caller nuevo (la query de
 * esta feature hoy, una RPC de repuestos mañana) sólo tiene que juntar las
 * tres listas y llamarla.
 */
export function resolveContactOptionsByPurpose({
  purpose,
  categories,
  companies,
  companyCategoryLinks,
}: {
  purpose: ContactCategoryPurposeKey
  categories: PurposeCategory[]
  companies: PurposeCompany[]
  companyCategoryLinks: CompanyCategoryLink[]
}): ContactOptionsByPurpose {
  const sharedCompanies = companies.filter((c) => c.visibility === 'shared')
  const markedCategory = categories.find(
    (c) => c.is_active && c.purpose_key === purpose,
  )

  if (markedCategory == null) {
    return {
      options: sharedCompanies.map(toOption).sort(byName),
      hasMarkedCategory: false,
    }
  }

  const linkedCompanyIds = new Set(
    companyCategoryLinks
      .filter((link) => link.category_id === markedCategory.id)
      .map((link) => link.company_id),
  )

  return {
    options: sharedCompanies
      .filter((c) => linkedCompanyIds.has(c.id))
      .map(toOption)
      .sort(byName),
    hasMarkedCategory: true,
  }
}
