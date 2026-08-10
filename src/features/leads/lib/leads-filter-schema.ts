/**
 * Esquema del panel de filtros del CRM de leads y su lectura desde la URL.
 *
 * Puro (sin I/O): recibe los catálogos ya cargados por la página
 * (`getLeadFilterOptions`). No sustituye a `buildLeadsFilters`, que sigue
 * alimentando el `FilterBar` compacto del dashboard y del drawer de lead.
 */

import { LEAD_ORIGIN_OPTIONS } from '@/features/leads/lib/lead-origin'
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
    { value: 'numero', label: 'Número de lead' },
  ],
}

const toOptions = (values: string[]) =>
  values.map((v) => ({ value: v, label: v }))

export function buildLeadFilterGroups(
  options: LeadFilterOptions,
): FilterGroupDef[] {
  const P = LEAD_FILTER_PARAMS

  const groups: FilterGroupDef[] = [
    {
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
          options: LEAD_ORIGIN_OPTIONS.map((o) => ({
            value: o.value,
            label: o.label,
            color: o.color,
          })),
          collapseAfter: 6,
        },
      ],
    },
  ]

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
    types: keep(parseList(sp[P.type]), Constants.public.Enums.lead_type),
    origins: keep(parseList(sp[P.origin]), Constants.public.Enums.lead_origin),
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

/** Fecha de corte de "sin seguimiento en N días" (ISO), o `null` si no aplica. */
export function coldCutoff(days: number | null): string | null {
  if (days == null || !Number.isFinite(days)) {
    return null
  }
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - days)
  return cutoff.toISOString()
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
  },
  f: LeadFilters,
  tagIds: string[],
): boolean {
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
