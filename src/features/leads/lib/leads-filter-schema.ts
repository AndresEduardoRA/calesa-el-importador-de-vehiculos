/**
 * Esquema del panel de filtros del CRM de leads y su lectura desde la URL.
 *
 * Puro (sin I/O): recibe los catálogos ya cargados por la página
 * (`getLeadFilterOptions`).
 *
 * Es el esquema único de `/leads`: lo comparten las dos vistas (`?vista=lista`
 * y `?vista=oportunidades`), que leen el mismo `searchParams` con
 * `parseLeadFilters` y aplican las mismas reglas con `buildLeadPredicates`.
 */

import { GENDER_OPTIONS } from '@/features/leads/components/lead-form/types'
import {
  parseDateFrom,
  parseDateTo,
  parseList,
  parseNumberParam,
  type FilterSearchParams,
} from '@/lib/filter-params'
import { Constants, type LeadOrigin, type LeadType } from '@/types/database'
import type {
  FilterGroupDef,
  FilterSortConfig,
} from '@/components/ui/filters/types'
import type { LeadFilterOptions } from '@/features/leads/queries/lead-filter-options'

export const LEAD_FILTER_PARAMS = {
  search: 'q',
  favorite: 'favoritos',
  mineOnly: 'solo_mios',
  struck: 'ocultar_tachados',
  type: 'tipo',
  origin: 'origen',
  tag: 'etiqueta',
  cold: 'frio',
  city: 'ciudad',
  country: 'pais',
  gender: 'genero',
  ageMin: 'edad_min',
  ageMax: 'edad_max',
  followUpFrom: 'contacto_desde',
  followUpTo: 'contacto_hasta',
  createdFrom: 'creado_desde',
  createdTo: 'creado_hasta',
  sort: 'orden',
} as const

const LEAD_TYPE_OPTIONS = [
  { value: 'lead', label: 'Lead' },
  { value: 'prospect', label: 'Prospecto' },
  { value: 'client', label: 'Cliente' },
]

/** Orden del listado — se conserva tal cual estaba en `buildLeadsFilters`. */
export const LEAD_SORT: FilterSortConfig = {
  param: LEAD_FILTER_PARAMS.sort,
  label: 'Ordenar por',
  options: [
    { value: 'ultimo_contacto', label: 'Último seguimiento' },
    { value: 'reciente', label: 'Más reciente agregado' },
    { value: 'antiguo', label: 'Más antiguo agregado' },
    { value: 'sin_contacto', label: 'Sin seguimiento (más fríos)' },
    { value: 'temperatura', label: 'Temperatura (más fríos primero)' },
    {
      value: 'temperatura_calida',
      label: 'Temperatura (más calientes primero)',
    },
    { value: 'numero', label: 'Número de lead' },
  ],
}

const toOptions = (values: string[]) =>
  values.map((v) => ({ value: v, label: v }))

/**
 * Valores reconocidos del param «Tachados» — compartidos con
 * `leads-list.tsx` (que lee el param crudo para el ajuste local del
 * acumulador) para no duplicar los literales.
 */
export const LEAD_STRUCK_FILTER_VALUES = {
  hide: '1',
  only: 'solo',
} as const

/**
 * Construye el panel de filtros de `/leads`.
 *
 * `includeFavorites` existe porque este esquema lo comparten las dos vistas de
 * la ruta y sólo el listado resuelve el filtro de favoritos: mostrarlo en el
 * tablero de oportunidades sería un control que no hace nada. Mismo criterio
 * con el que `page.tsx` ya condiciona `LEAD_SORT`.
 *
 * "Tachados" no tiene un gate equivalente: a diferencia de favoritos,
 * `is_struck_by_me` es una columna real de `leads_safe` y ya entra en
 * `buildLeadPredicates`, que las dos vistas aplican por igual — mostrar el
 * control en el tablero no es un no-op ahí.
 *
 * `showMineOnlyToggle` es distinto de los dos anteriores: gatea por **rol**
 * (admin/owner reales, vía `getLeadsListScope`), no por vista — a diferencia
 * de favoritos, `advisorScopeId` sí llega a las dos vistas (listado y
 * `getPipelineBoardData` del tablero), así que el control tiene que verse y
 * funcionar en ambas.
 */
export function buildLeadFilterGroups(
  options: LeadFilterOptions,
  {
    includeFavorites = false,
    showMineOnlyToggle = false,
  }: { includeFavorites?: boolean; showMineOnlyToggle?: boolean } = {},
): FilterGroupDef[] {
  const P = LEAD_FILTER_PARAMS

  const groups: FilterGroupDef[] = []

  // Un `single` de una sola opción ya es un toggle: `SingleField` limpia el
  // param al volver a pulsar la opción activa. No hace falta un `kind` nuevo
  // y `buildActiveChips` lo pinta como chip sin tocar nada.
  groups.push({
    id: 'vista',
    label: 'Vista',
    defaultOpen: true,
    fields: [
      ...(includeFavorites
        ? [
            {
              kind: 'single' as const,
              label: 'Ver',
              param: P.favorite,
              options: [{ value: '1', label: 'Solo favoritos' }],
            },
          ]
        : []),
      ...(showMineOnlyToggle
        ? [
            {
              kind: 'single' as const,
              label: 'Ámbito',
              param: P.mineOnly,
              options: [{ value: '1', label: 'Solo mis leads' }],
            },
          ]
        : []),
      {
        kind: 'single',
        label: 'Tachados',
        param: P.struck,
        options: [
          { value: LEAD_STRUCK_FILTER_VALUES.hide, label: 'Ocultar tachados' },
          { value: LEAD_STRUCK_FILTER_VALUES.only, label: 'Solo tachados' },
        ],
      },
    ],
  })

  groups.push({
    id: 'clasificacion',
    label: 'Clasificación',
    defaultOpen: true,
    fields: [
      {
        kind: 'multi',
        label: 'Tipo',
        param: P.type,
        options: LEAD_TYPE_OPTIONS,
      },
      {
        kind: 'multi',
        label: 'Origen',
        param: P.origin,
        options: options.origins.map((o) => ({
          value: o.key,
          label: o.label,
          color: o.color,
        })),
        collapseAfter: 6,
      },
    ],
  })

  if (options.tags.length > 0) {
    groups.push({
      id: 'etiquetas',
      label: 'Etiquetas',
      defaultOpen: true,
      fields: [
        {
          kind: 'multi',
          label: 'Etiquetas',
          param: P.tag,
          options: options.tags.map((t) => ({
            value: t.id,
            label: t.name,
            color: t.color,
          })),
          searchable: options.tags.length > 10,
          collapseAfter: 8,
        },
      ],
    })
  }

  groups.push({
    id: 'seguimiento',
    label: 'Seguimiento',
    defaultOpen: true,
    fields: [
      {
        kind: 'single',
        label: 'Sin seguimiento',
        param: P.cold,
        options: [
          { value: '7', label: '+7 días' },
          { value: '15', label: '+15 días' },
          { value: '30', label: '+30 días' },
        ],
      },
      {
        kind: 'date-range',
        label: 'Último seguimiento',
        fromParam: P.followUpFrom,
        toParam: P.followUpTo,
      },
    ],
  })

  const locationFields: FilterGroupDef['fields'] = []
  if (options.cities.length > 0) {
    locationFields.push({
      kind: 'multi',
      label: 'Ciudad',
      param: P.city,
      options: toOptions(options.cities),
      searchable: options.cities.length > 10,
      collapseAfter: 8,
    })
  }
  if (options.countries.length > 0) {
    locationFields.push({
      kind: 'multi',
      label: 'País',
      param: P.country,
      options: toOptions(options.countries),
      searchable: options.countries.length > 10,
      collapseAfter: 8,
    })
  }
  if (locationFields.length > 0) {
    groups.push({ id: 'ubicacion', label: 'Ubicación', fields: locationFields })
  }

  groups.push(
    {
      id: 'perfil',
      label: 'Perfil',
      fields: [
        {
          kind: 'multi',
          label: 'Género',
          param: P.gender,
          // La opción vacía del formulario es "sin dato", no un filtro.
          options: GENDER_OPTIONS.filter((o) => o.value !== ''),
        },
        {
          kind: 'range',
          label: 'Edad',
          minParam: P.ageMin,
          maxParam: P.ageMax,
          placeholderMin: '18',
          placeholderMax: '99',
        },
      ],
    },
    {
      id: 'registro',
      label: 'Registro',
      fields: [
        {
          kind: 'date-range',
          label: 'Fecha de alta',
          fromParam: P.createdFrom,
          toParam: P.createdTo,
        },
      ],
    },
  )

  return groups
}

/** Filtros de leads ya normalizados desde la URL. */
export interface LeadFilters {
  /**
   * «Solo mis favoritos». No está en `buildLeadPredicates`: el listado lo
   * aplica como `.eq('is_favorite_by_me', true)` y la rama `?q=` lo lee de la
   * fila del RPC; el tablero no lo ofrece.
   */
  favoritesOnly: boolean
  /**
   * «Solo mis leads» (admin/owner). Igual que `favoritesOnly`, no pasa por
   * `buildLeadPredicates`/`matchesLeadFilters`: se resuelve en el servidor a
   * `advisorScopeId` y viaja como predicado (`ownedLeadsOrFilter`), nunca como
   * lista de ids.
   */
  mineOnly: boolean
  /**
   * «Tachados»: `null` = todos, `'hide'` = ocultar tachados, `'only'` = solo
   * tachados. A diferencia de favoritos, sí es un predicado real.
   */
  struck: 'hide' | 'only' | null
  types: LeadType[]
  origins: LeadOrigin[]
  tags: string[]
  cold: number | null
  cities: string[]
  countries: string[]
  genders: string[]
  ageMin: number | null
  ageMax: number | null
  followUpFrom: string | null
  followUpTo: string | null
  createdFrom: string | null
  createdTo: string | null
}

export function parseLeadFilters(sp: FilterSearchParams): LeadFilters {
  const P = LEAD_FILTER_PARAMS
  const keep = <T extends string>(values: string[], allowed: readonly T[]) =>
    values.filter((v): v is T => (allowed as readonly string[]).includes(v))

  return {
    favoritesOnly: sp[P.favorite] === '1',
    mineOnly: sp[P.mineOnly] === '1',
    struck: parseStruckFilter(sp[P.struck]),
    types: keep(parseList(sp[P.type]), Constants.public.Enums.lead_type),
    // `lead_origin` ya no es un enum — el catálogo vive en `lead_origins`
    // (tabla administrable) y se resuelve bajo RLS, así que no hay una lista
    // cerrada en tiempo de compilación contra la cual validar acá. Mismo
    // trato que `tags`/`cities` en este archivo: solo llega a un `.in()`.
    origins: parseList(sp[P.origin]),
    tags: parseList(sp[P.tag]),
    cold: parseNumberParam(sp[P.cold]),
    cities: parseList(sp[P.city]),
    countries: parseList(sp[P.country]),
    genders: parseList(sp[P.gender]),
    ageMin: parseNumberParam(sp[P.ageMin]),
    ageMax: parseNumberParam(sp[P.ageMax]),
    followUpFrom: parseDateFrom(sp[P.followUpFrom]),
    followUpTo: parseDateTo(sp[P.followUpTo]),
    createdFrom: parseDateFrom(sp[P.createdFrom]),
    createdTo: parseDateTo(sp[P.createdTo]),
  }
}

/**
 * Traduce el valor crudo del param «Tachados» a `'hide' | 'only' | null`. Un
 * valor viejo o inválido (booleano `true`/`false`, basura, lo que sea) cae a
 * `null` — "todos" — en vez de romper.
 */
function parseStruckFilter(value: string | undefined): 'hide' | 'only' | null {
  if (value === LEAD_STRUCK_FILTER_VALUES.hide) {
    return 'hide'
  }
  if (value === LEAD_STRUCK_FILTER_VALUES.only) {
    return 'only'
  }
  return null
}

/** Fecha de corte de "sin seguimiento en N días" (ISO), o `null` si no aplica. */
function coldCutoff(days: number | null): string | null {
  if (days == null || !Number.isFinite(days)) {
    return null
  }
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - days)
  return cutoff.toISOString()
}

/**
 * Centinela para un `.in(…)` que no debe matchear ningún lead. Hace falta
 * porque una lista vacía es sintaxis inválida en PostgREST: sin esto, el filtro
 * se caería entero y devolvería de más en vez de nada.
 */
export const NO_MATCH_LEAD_ID = '00000000-0000-0000-0000-000000000000'

/** Predicado de PostgREST sobre una columna de `leads_safe`, sin prefijo. */
export type LeadPredicate =
  | { kind: 'in'; column: string; values: string[] }
  | { kind: 'eq'; column: string; value: string | number | boolean }
  | { kind: 'gte'; column: string; value: string | number }
  | { kind: 'lte'; column: string; value: string | number }
  | { kind: 'or'; expr: string }

/**
 * Traduce los filtros ya normalizados a predicados de PostgREST, con las
 * columnas **sin prefijo**.
 *
 * Existe para que las dos vistas de `/leads` no puedan divergir: el listado
 * consulta `leads_safe` directo y el tablero de oportunidades llega al mismo
 * lead como recurso embebido, así que la regla se escribe una sola vez y cada
 * consulta decide cómo aplicarla (el tablero antepone `lead.` a las columnas y
 * le pasa `referencedTable` al `or`).
 *
 * No cubre `tags` —vive en `lead_tag_assignments` y necesita I/O, ver
 * `getLeadIdsByTags`—, ni `favoritesOnly` —lo aplica `getLeadsList` sobre
 * `is_favorite_by_me`, y el tablero no lo ofrece—, ni la búsqueda libre `q`,
 * que tiene semántica distinta en cada vista. `struck` SÍ entra acá:
 * `is_struck_by_me` es una columna de `leads_safe` que ambas vistas aplican
 * igual, sin resolverse a ids primero.
 */
export function buildLeadPredicates(f: LeadFilters): LeadPredicate[] {
  const out: LeadPredicate[] = []

  if (f.struck === 'hide') {
    out.push({ kind: 'eq', column: 'is_struck_by_me', value: false })
  } else if (f.struck === 'only') {
    out.push({ kind: 'eq', column: 'is_struck_by_me', value: true })
  }
  if (f.types.length > 0) {
    out.push({ kind: 'in', column: 'type', values: f.types })
  }
  if (f.origins.length > 0) {
    out.push({ kind: 'in', column: 'origin', values: f.origins })
  }
  if (f.cities.length > 0) {
    out.push({ kind: 'in', column: 'city', values: f.cities })
  }
  if (f.countries.length > 0) {
    out.push({ kind: 'in', column: 'country', values: f.countries })
  }
  if (f.genders.length > 0) {
    out.push({ kind: 'in', column: 'gender', values: f.genders })
  }
  if (f.ageMin != null) {
    out.push({ kind: 'gte', column: 'age', value: f.ageMin })
  }
  if (f.ageMax != null) {
    out.push({ kind: 'lte', column: 'age', value: f.ageMax })
  }
  if (f.followUpFrom) {
    out.push({
      kind: 'gte',
      column: 'last_follow_up_at',
      value: f.followUpFrom,
    })
  }
  if (f.followUpTo) {
    out.push({ kind: 'lte', column: 'last_follow_up_at', value: f.followUpTo })
  }
  if (f.createdFrom) {
    out.push({ kind: 'gte', column: 'created_at', value: f.createdFrom })
  }
  if (f.createdTo) {
    out.push({ kind: 'lte', column: 'created_at', value: f.createdTo })
  }

  // "Frío" incluye a los que nunca tuvieron seguimiento, así que es un OR y no
  // un simple `lte` — mismo criterio que `matchesLeadFilters`.
  const cutoff = coldCutoff(f.cold)
  if (cutoff) {
    out.push({
      kind: 'or',
      expr: `last_follow_up_at.is.null,last_follow_up_at.lte.${cutoff}`,
    })
  }

  return out
}

/**
 * Mismos predicados que la rama SQL, aplicados en memoria.
 *
 * Lo necesita la búsqueda libre: `search_leads` es un RPC y no admite filtros
 * extra, pero **ya aplicó la RLS**, así que acotar su resultado aquí es seguro
 * — nunca puede ampliar lo que el usuario ve.
 */
export function matchesLeadFilters(
  lead: {
    type: LeadType | null
    origin: LeadOrigin | null
    city: string | null
    country: string | null
    gender: string | null
    age: number | null
    last_follow_up_at: string | null
    created_at: string | null
    is_struck_by_me: boolean | null
  },
  f: LeadFilters,
  tagIds: string[],
): boolean {
  if (f.struck === 'hide' && lead.is_struck_by_me) {
    return false
  }
  if (f.struck === 'only' && !lead.is_struck_by_me) {
    return false
  }
  if (f.types.length > 0 && (!lead.type || !f.types.includes(lead.type))) {
    return false
  }
  if (
    f.origins.length > 0 &&
    (!lead.origin || !f.origins.includes(lead.origin))
  ) {
    return false
  }
  if (f.tags.length > 0 && !f.tags.some((t) => tagIds.includes(t))) {
    return false
  }
  if (f.cities.length > 0 && !inList(f.cities, lead.city)) {
    return false
  }
  if (f.countries.length > 0 && !inList(f.countries, lead.country)) {
    return false
  }
  if (f.genders.length > 0 && !inList(f.genders, lead.gender)) {
    return false
  }
  if (f.ageMin != null && (lead.age == null || lead.age < f.ageMin)) {
    return false
  }
  if (f.ageMax != null && (lead.age == null || lead.age > f.ageMax)) {
    return false
  }
  const cutoff = coldCutoff(f.cold)
  if (
    cutoff != null &&
    lead.last_follow_up_at != null &&
    lead.last_follow_up_at > cutoff
  ) {
    return false
  }
  if (!withinRange(lead.last_follow_up_at, f.followUpFrom, f.followUpTo)) {
    return false
  }
  if (!withinRange(lead.created_at, f.createdFrom, f.createdTo)) {
    return false
  }
  return true
}

/**
 * Acota en memoria el resultado de `search_leads` (RPC sin filtros propios):
 * ámbito del asesor (o del admin/owner con «solo los míos») ∩ favoritos ∩ el
 * resto del panel (`matchesLeadFilters`). Mismo motivo que ese matcher: el RPC
 * ya aplicó la RLS, así que acotar acá nunca puede ampliar lo que el usuario
 * ve, solo acotar más — es el mismo intersect que la rama sin búsqueda de
 * `getLeadsList` arma como `.in('id', …)`.
 */
export function scopeSearchResults<
  T extends { id: string } & Parameters<typeof matchesLeadFilters>[0],
>(
  found: T[],
  f: LeadFilters,
  tagIdsByLead: Map<string, string[]>,
  scopedIds: string[] | null,
  favoriteIds: string[] | null,
): T[] {
  const scoped = scopedIds != null ? new Set(scopedIds) : null
  const favorites = favoriteIds != null ? new Set(favoriteIds) : null
  return found.filter(
    (lead) =>
      (scoped == null || scoped.has(lead.id)) &&
      (favorites == null || favorites.has(lead.id)) &&
      matchesLeadFilters(lead, f, tagIdsByLead.get(lead.id) ?? []),
  )
}

function inList(values: string[], value: string | null): boolean {
  return value != null && values.includes(value)
}

/** Rango inclusivo sobre un timestamp ISO; sin fecha, el registro no entra. */
function withinRange(
  value: string | null,
  from: string | null,
  to: string | null,
): boolean {
  if (from == null && to == null) {
    return true
  }
  if (value == null) {
    return false
  }
  if (from != null && value < from) {
    return false
  }
  if (to != null && value > to) {
    return false
  }
  return true
}

/** `true` si algún filtro del panel está activo (no cuenta búsqueda ni orden). */
export function hasActiveLeadFilters(f: LeadFilters): boolean {
  return (
    f.favoritesOnly ||
    f.mineOnly ||
    f.struck != null ||
    f.types.length > 0 ||
    f.origins.length > 0 ||
    f.tags.length > 0 ||
    f.cold != null ||
    f.cities.length > 0 ||
    f.countries.length > 0 ||
    f.genders.length > 0 ||
    f.ageMin != null ||
    f.ageMax != null ||
    f.followUpFrom != null ||
    f.followUpTo != null ||
    f.createdFrom != null ||
    f.createdTo != null
  )
}

/**
 * Clave que identifica la vista del listado (filtros + búsqueda + orden +
 * `?vista=`), para no restaurar una posición guardada bajo otra combinación.
 *
 * **Sólo mira los params de filtro, y en orden alfabético fijo.** Serializar
 * los `searchParams` crudos no sirve para esto por dos motivos: (1) arrastra
 * params de UI como `?lead=` y `?ltab=`, que nuqs escribe con `shallow: true`
 * y por lo tanto NO están en el `searchParams` que ve el servidor al guardar,
 * pero SÍ al volver — la clave nunca coincidía; (2) dependería del orden de
 * las claves en la URL, así que los mismos filtros escritos en distinto orden
 * darían claves distintas.
 *
 * Un param ausente y uno vacío (`?ciudad=`) dan la misma clave: son la misma
 * vista.
 */
export function buildLeadsFilterKey(sp: FilterSearchParams): string {
  const keys = [...Object.values(LEAD_FILTER_PARAMS), 'vista'].sort()
  return keys.map((key) => `${key}=${sp[key] ?? ''}`).join('&')
}
