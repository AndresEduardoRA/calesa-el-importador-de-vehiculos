import { LEAD_ORIGIN_OPTIONS } from '@/features/leads/lib/lead-origin'
import type { LeadTag } from '@/types/database'

interface LeadFilter {
  param: string
  label: string
  options: { value: string; label: string }[]
}

/** Filtros de la barra superior de la lista de leads. */
export function buildLeadsFilters(myTags: LeadTag[]): LeadFilter[] {
  return [
    {
      param: 'tipo',
      label: 'Tipo',
      options: [
        { value: 'lead', label: 'Lead' },
        { value: 'prospect', label: 'Prospecto' },
        { value: 'client', label: 'Cliente' },
      ],
    },
    {
      param: 'origen',
      label: 'Origen',
      options: LEAD_ORIGIN_OPTIONS.map((o) => ({
        value: o.value,
        label: o.label,
      })),
    },
    {
      param: 'orden',
      label: 'Ordenar por',
      options: [
        { value: 'ultimo_contacto', label: 'Último seguimiento' },
        { value: 'reciente', label: 'Más reciente agregado' },
        { value: 'antiguo', label: 'Más antiguo agregado' },
        { value: 'sin_contacto', label: 'Sin seguimiento (más fríos)' },
        { value: 'numero', label: 'Número de lead' },
      ],
    },
    {
      param: 'frio',
      label: 'Sin seguimiento',
      options: [
        { value: '7', label: '+7 días sin seguimiento' },
        { value: '15', label: '+15 días sin seguimiento' },
        { value: '30', label: '+30 días sin seguimiento' },
      ],
    },
    ...(myTags.length > 0
      ? [
          {
            param: 'etiqueta',
            label: 'Etiqueta',
            options: myTags.map((t) => ({ value: t.id, label: t.name })),
          },
        ]
      : []),
  ]
}
