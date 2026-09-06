import { describe, expect, it } from 'vitest'
import {
  buildLeadFilterGroups,
  buildLeadPredicates,
  buildLeadsFilterKey,
  hasActiveLeadFilters,
  LEAD_FILTER_PARAMS,
  matchesLeadFilters,
  parseLeadFilters,
  scopeSearchResults,
  LEAD_SORT,
  type LeadFilters,
} from '@/features/leads/lib/leads-filter-schema'

const EMPTY_OPTIONS = { cities: [], countries: [], tags: [], origins: [] }

function baseFilters(overrides: Partial<LeadFilters> = {}): LeadFilters {
  return {
    favoritesOnly: false,
    mineOnly: false,
    struck: null,
    types: [],
    origins: [],
    tags: [],
    cold: null,
    cities: [],
    countries: [],
    genders: [],
    ageMin: null,
    ageMax: null,
    followUpFrom: null,
    followUpTo: null,
    createdFrom: null,
    createdTo: null,
    ...overrides,
  }
}

function baseLead(overrides: { is_struck_by_me: boolean | null }) {
  return {
    type: null,
    origin: null,
    city: null,
    country: null,
    gender: null,
    age: null,
    last_follow_up_at: null,
    created_at: null,
    ...overrides,
  }
}

describe('parseLeadFilters — struck', () => {
  it('sin param cae a null (todos)', () => {
    expect(parseLeadFilters({}).struck).toBeNull()
  })

  it('ocultar_tachados=1 parsea a hide', () => {
    expect(parseLeadFilters({ ocultar_tachados: '1' }).struck).toBe('hide')
  })

  it('ocultar_tachados=solo parsea a only', () => {
    expect(parseLeadFilters({ ocultar_tachados: 'solo' }).struck).toBe('only')
  })

  it.each(['true', '0', 'x', ''])(
    'valor viejo o inválido (%s) cae a null (todos)',
    (value) => {
      expect(parseLeadFilters({ ocultar_tachados: value }).struck).toBeNull()
    },
  )
})

describe('parseLeadFilters — mineOnly', () => {
  it('sin param cae a false (todos)', () => {
    expect(parseLeadFilters({}).mineOnly).toBe(false)
  })

  it('solo_mios=1 parsea a true', () => {
    expect(parseLeadFilters({ solo_mios: '1' }).mineOnly).toBe(true)
  })

  it.each(['true', '0', 'x', ''])(
    'valor viejo o inválido (%s) cae a false (todos)',
    (value) => {
      expect(parseLeadFilters({ solo_mios: value }).mineOnly).toBe(false)
    },
  )
})

describe('hasActiveLeadFilters — mineOnly', () => {
  it('true cuenta como filtro activo', () => {
    expect(hasActiveLeadFilters(baseFilters({ mineOnly: true }))).toBe(true)
  })

  it('false, sin otros filtros, no cuenta como activo', () => {
    expect(hasActiveLeadFilters(baseFilters({ mineOnly: false }))).toBe(false)
  })
})

describe('buildLeadPredicates — struck', () => {
  it('null no agrega predicado sobre is_struck_by_me', () => {
    const predicates = buildLeadPredicates(baseFilters({ struck: null }))
    expect(
      predicates.find((p) => 'column' in p && p.column === 'is_struck_by_me'),
    ).toBeUndefined()
  })

  it('hide agrega eq is_struck_by_me = false', () => {
    const predicates = buildLeadPredicates(baseFilters({ struck: 'hide' }))
    expect(predicates).toContainEqual({
      kind: 'eq',
      column: 'is_struck_by_me',
      value: false,
    })
  })

  it('only agrega eq is_struck_by_me = true', () => {
    const predicates = buildLeadPredicates(baseFilters({ struck: 'only' }))
    expect(predicates).toContainEqual({
      kind: 'eq',
      column: 'is_struck_by_me',
      value: true,
    })
  })
})

describe('matchesLeadFilters — struck', () => {
  const struckLead = baseLead({ is_struck_by_me: true })
  const notStruckLead = baseLead({ is_struck_by_me: false })

  it('null (todos) matchea ambos', () => {
    const f = baseFilters({ struck: null })
    expect(matchesLeadFilters(struckLead, f, [])).toBe(true)
    expect(matchesLeadFilters(notStruckLead, f, [])).toBe(true)
  })

  it('hide (ocultar tachados) excluye al tachado', () => {
    const f = baseFilters({ struck: 'hide' })
    expect(matchesLeadFilters(struckLead, f, [])).toBe(false)
    expect(matchesLeadFilters(notStruckLead, f, [])).toBe(true)
  })

  it('only (solo tachados) excluye al no tachado', () => {
    const f = baseFilters({ struck: 'only' })
    expect(matchesLeadFilters(struckLead, f, [])).toBe(true)
    expect(matchesLeadFilters(notStruckLead, f, [])).toBe(false)
  })
})

describe('hasActiveLeadFilters — struck', () => {
  it('hide cuenta como filtro activo', () => {
    expect(hasActiveLeadFilters(baseFilters({ struck: 'hide' }))).toBe(true)
  })

  it('only cuenta como filtro activo', () => {
    expect(hasActiveLeadFilters(baseFilters({ struck: 'only' }))).toBe(true)
  })

  it('null, sin otros filtros, no cuenta como activo', () => {
    expect(hasActiveLeadFilters(baseFilters({ struck: null }))).toBe(false)
  })
})

describe('scopeSearchResults', () => {
  function leadWith(id: string) {
    return { id, ...baseLead({ is_struck_by_me: null }) }
  }

  const found = [leadWith('a'), leadWith('b'), leadWith('c')]
  const f = baseFilters()

  it('sin ámbito ni favoritos, no filtra por id (solo matchesLeadFilters)', () => {
    const result = scopeSearchResults(found, f, new Map(), null, null)
    expect(result.map((l) => l.id)).toEqual(['a', 'b', 'c'])
  })

  it('con ámbito acotado, excluye los leads fuera de ese ámbito — cubre "solo los míos" también en la búsqueda libre', () => {
    const result = scopeSearchResults(found, f, new Map(), ['a', 'c'], null)
    expect(result.map((l) => l.id)).toEqual(['a', 'c'])
  })

  it('combina ámbito y favoritos como una intersección', () => {
    const result = scopeSearchResults(
      found,
      f,
      new Map(),
      ['a', 'b'],
      ['b', 'c'],
    )
    expect(result.map((l) => l.id)).toEqual(['b'])
  })

  it('sigue aplicando matchesLeadFilters (ej. tachados) sobre lo que sobrevive al ámbito', () => {
    const struck = { id: 'd', ...baseLead({ is_struck_by_me: true }) }
    const withStruck = [...found, struck]
    const result = scopeSearchResults(
      withStruck,
      baseFilters({ struck: 'hide' }),
      new Map(),
      null,
      null,
    )
    expect(result.map((l) => l.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('buildLeadFilterGroups — showMineOnlyToggle', () => {
  function fieldsOfVista(groups: ReturnType<typeof buildLeadFilterGroups>) {
    return groups.find((g) => g.id === 'vista')?.fields ?? []
  }

  it('true: el grupo "vista" incluye el campo de ámbito', () => {
    const groups = buildLeadFilterGroups(EMPTY_OPTIONS, {
      showMineOnlyToggle: true,
    })
    const fields = fieldsOfVista(groups)
    expect(
      fields.some(
        (f) => 'param' in f && f.param === LEAD_FILTER_PARAMS.mineOnly,
      ),
    ).toBe(true)
  })

  it('false (default): el grupo "vista" no lo incluye', () => {
    const groups = buildLeadFilterGroups(EMPTY_OPTIONS)
    const fields = fieldsOfVista(groups)
    expect(
      fields.some(
        (f) => 'param' in f && f.param === LEAD_FILTER_PARAMS.mineOnly,
      ),
    ).toBe(false)
  })
})

describe('buildLeadsFilterKey', () => {
  it('no depende del orden de las claves en la URL', () => {
    expect(buildLeadsFilterKey({ tipo: 'client', ciudad: 'Santa Cruz' })).toBe(
      buildLeadsFilterKey({ ciudad: 'Santa Cruz', tipo: 'client' }),
    )
  })

  it('ignora los params de UI (`lead`, `ltab`), que es lo que rompía el restore', () => {
    // Al guardar la posición, el `searchParams` del servidor NO tiene `lead`
    // (nuqs lo escribe con `shallow: true`); al volver de la página completa,
    // la URL sí lo trae. Si entrara en la clave, nunca coincidirían.
    expect(buildLeadsFilterKey({ tipo: 'client' })).toBe(
      buildLeadsFilterKey({
        tipo: 'client',
        lead: 'abc',
        ltab: 'seguimientos',
      }),
    )
  })

  it('un param ausente y uno vacío son la misma vista', () => {
    expect(buildLeadsFilterKey({})).toBe(buildLeadsFilterKey({ ciudad: '' }))
  })

  it('distingue filtros, búsqueda, orden y vista', () => {
    const base = buildLeadsFilterKey({})
    expect(buildLeadsFilterKey({ tipo: 'client' })).not.toBe(base)
    expect(buildLeadsFilterKey({ q: 'juan' })).not.toBe(base)
    expect(buildLeadsFilterKey({ orden: 'antiguo' })).not.toBe(base)
    expect(buildLeadsFilterKey({ vista: 'oportunidades' })).not.toBe(base)
  })

  it('distingue dos valores distintos del mismo filtro', () => {
    expect(buildLeadsFilterKey({ ciudad: 'La Paz' })).not.toBe(
      buildLeadsFilterKey({ ciudad: 'Tarija' }),
    )
  })
})

describe('LEAD_SORT — opciones de temperatura', () => {
  // Regresión: los `value` acá tienen que coincidir con los `case` que lee
  // leads-list.ts. Un rename de un lado sin el otro deja la opción del
  // dropdown ordenando por el `default` (created_at desc) en silencio.
  it('expone "temperatura" y "temperatura_calida" como pareja frío/caliente', () => {
    const values = LEAD_SORT.options.map((o) => o.value)
    expect(values).toContain('temperatura')
    expect(values).toContain('temperatura_calida')
  })
})
