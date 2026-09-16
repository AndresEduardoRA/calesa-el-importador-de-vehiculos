import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'

export type VisibilityFilterValue = 'all' | 'shared' | 'private'

/** Sin acentos y en minúscula, para que "Chapería" matchee "chaperia". */
function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/**
 * Busca por nombre, ciudad, país, teléfono, email, dirección, nombre del
 * rubro y nombre/puesto de los encargados — sin distinguir mayúsculas ni
 * acentos. `categoryNamesById` es opcional (default `{}`) para no romper los
 * llamados existentes que todavía no tienen ese lookup a mano.
 */
export function matchesEmpresaSearch(
  empresa: EmpresaWithCategories,
  search: string,
  categoryNamesById: Record<string, string> = {},
): boolean {
  const q = fold(search.trim())
  if (q === '') {
    return true
  }
  const haystack = [
    empresa.name,
    empresa.city,
    empresa.country,
    empresa.phone,
    empresa.email,
    empresa.address,
    ...empresa.categoryIds.map((id) => categoryNamesById[id]),
    ...empresa.people.flatMap((p) => [p.full_name, p.position]),
  ]
    .filter((v): v is string => v != null)
    .map(fold)
    .join(' ')
  return haystack.includes(q)
}

/**
 * `all` no filtra. Es un filtro de exhibición sobre lo que RLS ya devolvió
 * (admin/owner: compartidas + propias) — nunca duplica ese criterio de
 * seguridad, solo decide qué mostrar de lo que ya llegó.
 */
export function matchesVisibilityFilter(
  empresa: EmpresaWithCategories,
  filter: VisibilityFilterValue,
): boolean {
  if (filter === 'all') {
    return true
  }
  return empresa.visibility === filter
}

/** Set vacío = sin filtro; si no, la empresa debe tener alguna categoría seleccionada. */
export function matchesCategoryFilter(
  empresa: EmpresaWithCategories,
  selectedCategoryIds: ReadonlySet<string>,
): boolean {
  if (selectedCategoryIds.size === 0) {
    return true
  }
  return empresa.categoryIds.some((id) => selectedCategoryIds.has(id))
}

export function filterEmpresas(
  empresas: EmpresaWithCategories[],
  search: string,
  visibility: VisibilityFilterValue,
  selectedCategoryIds: ReadonlySet<string>,
  categoryNamesById: Record<string, string> = {},
): EmpresaWithCategories[] {
  return empresas.filter(
    (e) =>
      matchesEmpresaSearch(e, search, categoryNamesById) &&
      matchesVisibilityFilter(e, visibility) &&
      matchesCategoryFilter(e, selectedCategoryIds),
  )
}

export interface EmpresaFilterCounts {
  all: number
  shared: number
  private: number
  byCategory: Record<string, number>
}

/** Conteos por píldora, sobre la lista completa (no la ya filtrada por búsqueda). */
export function countEmpresas(
  empresas: EmpresaWithCategories[],
): EmpresaFilterCounts {
  const byCategory: Record<string, number> = {}
  let shared = 0
  let priv = 0
  for (const e of empresas) {
    if (e.visibility === 'shared') {
      shared += 1
    } else if (e.visibility === 'private') {
      priv += 1
    }
    for (const catId of e.categoryIds) {
      byCategory[catId] = (byCategory[catId] ?? 0) + 1
    }
  }
  return { all: empresas.length, shared, private: priv, byCategory }
}
