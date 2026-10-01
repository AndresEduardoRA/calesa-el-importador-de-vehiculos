import { describe, expect, it } from 'vitest'
import { groupEmpresasByCategoria } from '@/features/contactos/lib/group-empresas'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'

function makeEmpresa(
  overrides: Partial<EmpresaWithCategories> & { id: string },
): EmpresaWithCategories {
  return {
    address: null,
    categoryIds: [],
    city: null,
    country: 'Bolivia',
    created_at: '2026-01-01T00:00:00Z',
    email: null,
    name: 'Empresa Genérica',
    notes: null,
    owner_id: 'owner-1',
    people: [],
    personCount: 0,
    phone: null,
    relation: null,
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    visibility: 'private',
    ...overrides,
  }
}

function makeCategoria(
  overrides: Partial<ContactCategory> & { id: string; name: string },
): ContactCategory {
  return {
    created_at: '2026-01-01T00:00:00Z',
    created_by: null,
    description: null,
    is_active: true,
    purpose_key: null,
    sort_order: 0,
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

const NAVIERA = makeCategoria({ id: 'nav', name: 'Naviera', sort_order: 0 })
const DESPACHANTE = makeCategoria({
  id: 'desp',
  name: 'Despachante',
  sort_order: 1,
})

describe('groupEmpresasByCategoria', () => {
  it('agrupa cada empresa bajo su rubro, en el orden de las categorías', () => {
    const e1 = makeEmpresa({ id: '1', name: 'MSC', categoryIds: ['nav'] })
    const e2 = makeEmpresa({
      id: '2',
      name: 'Aduanera del Sur',
      categoryIds: ['desp'],
    })
    const groups = groupEmpresasByCategoria([e1, e2], [NAVIERA, DESPACHANTE])
    expect(groups.map((g) => g.name)).toEqual(['Naviera', 'Despachante'])
    expect(groups[0]?.empresas).toEqual([e1])
    expect(groups[0]?.count).toBe(1)
    expect(groups[1]?.empresas).toEqual([e2])
  })

  it('una empresa con N rubros aparece en los N grupos', () => {
    const e1 = makeEmpresa({
      id: '1',
      name: 'Transportes Altiplano',
      categoryIds: ['nav', 'desp'],
    })
    const groups = groupEmpresasByCategoria([e1], [NAVIERA, DESPACHANTE])
    expect(groups).toHaveLength(2)
    expect(groups[0]?.empresas).toEqual([e1])
    expect(groups[1]?.empresas).toEqual([e1])
  })

  it('las empresas sin rubro caen en un grupo "Sin rubro" al final', () => {
    const e1 = makeEmpresa({ id: '1', categoryIds: ['nav'] })
    const e2 = makeEmpresa({ id: '2', categoryIds: [] })
    const groups = groupEmpresasByCategoria([e1, e2], [NAVIERA, DESPACHANTE])
    expect(groups.map((g) => g.name)).toEqual(['Naviera', 'Sin rubro'])
    expect(groups[1]?.empresas).toEqual([e2])
  })

  it('los grupos sin resultados no se incluyen', () => {
    const e1 = makeEmpresa({ id: '1', categoryIds: ['nav'] })
    const groups = groupEmpresasByCategoria([e1], [NAVIERA, DESPACHANTE])
    expect(groups.map((g) => g.name)).toEqual(['Naviera'])
  })

  it('con la lista vacía no devuelve grupos', () => {
    expect(groupEmpresasByCategoria([], [NAVIERA, DESPACHANTE])).toEqual([])
  })
})
