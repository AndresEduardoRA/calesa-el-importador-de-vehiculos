import { describe, expect, it } from 'vitest'
import { resolveContactOptionsByPurpose } from './contact-category-purpose'

const CATEGORIES = [
  { id: 'cat-naviera', purpose_key: 'naviera', is_active: true },
  { id: 'cat-taller', purpose_key: 'taller', is_active: true },
  { id: 'cat-naviera-jubilada', purpose_key: null, is_active: false },
]

const COMPANIES = [
  { id: 'maersk', name: 'Maersk', visibility: 'shared' },
  { id: 'msc', name: 'MSC', visibility: 'shared' },
  { id: 'naviera-privada', name: 'Naviera Privada SRL', visibility: 'private' },
  { id: 'taller-x', name: 'Taller X', visibility: 'shared' },
]

const LINKS = [
  { company_id: 'maersk', category_id: 'cat-naviera' },
  { company_id: 'msc', category_id: 'cat-naviera' },
  { company_id: 'naviera-privada', category_id: 'cat-naviera' },
  { company_id: 'taller-x', category_id: 'cat-taller' },
]

describe('resolveContactOptionsByPurpose', () => {
  it('con categoría marcada: solo sus empresas, y solo las compartidas', () => {
    const result = resolveContactOptionsByPurpose({
      purpose: 'naviera',
      categories: CATEGORIES,
      companies: COMPANIES,
      companyCategoryLinks: LINKS,
    })

    expect(result.hasMarkedCategory).toBe(true)
    expect(result.options).toEqual([
      { id: 'maersk', name: 'Maersk' },
      { id: 'msc', name: 'MSC' },
    ])
  })

  it('sin categoría marcada: todas las empresas compartidas, sin importar su vínculo', () => {
    const result = resolveContactOptionsByPurpose({
      purpose: 'bodega_eeuu',
      categories: CATEGORIES,
      companies: COMPANIES,
      companyCategoryLinks: LINKS,
    })

    expect(result.hasMarkedCategory).toBe(false)
    expect(result.options).toEqual([
      { id: 'maersk', name: 'Maersk' },
      { id: 'msc', name: 'MSC' },
      { id: 'taller-x', name: 'Taller X' },
    ])
  })

  it('una categoría jubilada con el propósito no cuenta como marcada', () => {
    const categories = [
      ...CATEGORIES,
      { id: 'cat-courier-jubilada', purpose_key: 'courier', is_active: false },
    ]

    const result = resolveContactOptionsByPurpose({
      purpose: 'courier',
      categories,
      companies: COMPANIES,
      companyCategoryLinks: LINKS,
    })

    expect(result.hasMarkedCategory).toBe(false)
    expect(result.options.map((o) => o.id)).toEqual([
      'maersk',
      'msc',
      'taller-x',
    ])
  })

  it('ordena las opciones por nombre', () => {
    const result = resolveContactOptionsByPurpose({
      purpose: 'naviera',
      categories: CATEGORIES,
      companies: COMPANIES,
      companyCategoryLinks: LINKS,
    })

    expect(result.options.map((o) => o.name)).toEqual(['Maersk', 'MSC'])
  })
})
