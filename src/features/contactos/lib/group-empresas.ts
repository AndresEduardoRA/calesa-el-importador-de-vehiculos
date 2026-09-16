import { categoryColor } from '@/features/contactos/lib/category-colors'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'

export interface EmpresaGroup {
  key: string
  name: string
  color: string
  count: number
  empresas: EmpresaWithCategories[]
}

const SIN_RUBRO_KEY = '__sin-rubro__'
const SIN_RUBRO_COLOR = '#94a3b8'

/**
 * Agrupa por rubro en el orden de `categorias` (ya viene por `sort_order`
 * desde la query). Una empresa con N rubros aparece en los N grupos — el
 * conteo de cada grupo cuenta esas apariciones, no empresas únicas; el total
 * de empresas únicas es responsabilidad del caller (`empresas.length` de la
 * lista ya filtrada, antes de agrupar). Las empresas sin ningún rubro caen en
 * un grupo "Sin rubro" al final. Los grupos sin resultados no se incluyen.
 */
export function groupEmpresasByCategoria(
  empresas: EmpresaWithCategories[],
  categorias: ContactCategory[],
): EmpresaGroup[] {
  const groups = new Map<string, EmpresaGroup>()
  for (const cat of categorias) {
    groups.set(cat.id, {
      key: cat.id,
      name: cat.name,
      color: categoryColor(cat.name),
      count: 0,
      empresas: [],
    })
  }
  const sinRubro: EmpresaGroup = {
    key: SIN_RUBRO_KEY,
    name: 'Sin rubro',
    color: SIN_RUBRO_COLOR,
    count: 0,
    empresas: [],
  }

  for (const empresa of empresas) {
    if (empresa.categoryIds.length === 0) {
      sinRubro.empresas.push(empresa)
      continue
    }
    for (const catId of empresa.categoryIds) {
      groups.get(catId)?.empresas.push(empresa)
    }
  }

  return [...groups.values(), sinRubro]
    .filter((g) => g.empresas.length > 0)
    .map((g) => ({ ...g, count: g.empresas.length }))
}
