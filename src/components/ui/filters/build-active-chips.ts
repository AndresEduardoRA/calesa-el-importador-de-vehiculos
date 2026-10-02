/**
 * Deriva los chips activos y el contador desde el esquema + los searchParams.
 * Puro: sin React ni I/O, para poder razonarlo (y testearlo) aparte del render.
 */

import { formatDateParam, parseList } from '@/lib/filter-params'
import {
  fieldParams,
  type ActiveFilterChip,
  type FilterField,
  type FilterGroupDef,
} from '@/components/ui/filters/types'

type ParamReader = (param: string) => string | null

export function buildActiveChips(
  groups: FilterGroupDef[],
  get: ParamReader,
): ActiveFilterChip[] {
  return groups.flatMap((g) => g.fields.flatMap((f) => chipsForField(f, get)))
}

/** Params con valor de un grupo — alimenta el badge de cada accordion. */
export function activeCountForGroup(
  group: FilterGroupDef,
  get: ParamReader,
): number {
  return group.fields.reduce((acc, f) => acc + chipsForField(f, get).length, 0)
}

/** Todos los params gobernados por el esquema (para "Limpiar filtros"). */
export function allFilterParams(groups: FilterGroupDef[]): string[] {
  return groups.flatMap((g) => g.fields.flatMap(fieldParams))
}

function chipsForField(
  field: FilterField,
  get: ParamReader,
): ActiveFilterChip[] {
  switch (field.kind) {
    case 'multi': {
      const selected = parseList(get(field.param))
      return selected.flatMap((value) => {
        const option = field.options.find((o) => o.value === value)
        if (!option) {
          return []
        }
        return [
          {
            key: `${field.param}:${value}`,
            label: option.label,
            color: option.color,
            clear: [
              {
                param: field.param,
                value: serializeRemaining(selected, value),
              },
            ],
          },
        ]
      })
    }
    case 'single': {
      const value = get(field.param)
      const option = value
        ? field.options.find((o) => o.value === value)
        : undefined
      if (!option) {
        return []
      }
      return [
        {
          key: field.param,
          label: option.label,
          color: option.color,
          clear: [{ param: field.param, value: null }],
        },
      ]
    }
    case 'text': {
      const value = get(field.param)?.trim()
      if (!value) {
        return []
      }
      return [
        {
          key: field.param,
          label: `${field.label}: ${value}`,
          clear: [{ param: field.param, value: null }],
        },
      ]
    }
    case 'bool': {
      const value = get(field.param)
      if (value !== 'true' && value !== 'false') {
        return []
      }
      return [
        {
          key: field.param,
          label: value === 'true' ? field.trueLabel : field.falseLabel,
          clear: [{ param: field.param, value: null }],
        },
      ]
    }
    case 'range': {
      const min = get(field.minParam)?.trim()
      const max = get(field.maxParam)?.trim()
      if (!min && !max) {
        return []
      }
      const unit = field.unit ?? ''
      const text =
        min && max
          ? `${unit}${min} – ${unit}${max}`
          : min
            ? `≥ ${unit}${min}`
            : `≤ ${unit}${max}`
      return [
        {
          key: field.minParam,
          label: `${field.label}: ${text}`,
          clear: [
            { param: field.minParam, value: null },
            { param: field.maxParam, value: null },
          ],
        },
      ]
    }
    case 'date-range': {
      const from = get(field.fromParam)?.trim()
      const to = get(field.toParam)?.trim()
      if (!from && !to) {
        return []
      }
      const text =
        from && to
          ? `${formatDateParam(from)} – ${formatDateParam(to)}`
          : from
            ? `desde ${formatDateParam(from)}`
            : `hasta ${formatDateParam(to as string)}`
      return [
        {
          key: field.fromParam,
          label: `${field.label}: ${text}`,
          clear: [
            { param: field.fromParam, value: null },
            { param: field.toParam, value: null },
          ],
        },
      ]
    }
  }
}

function serializeRemaining(selected: string[], remove: string): string | null {
  const rest = selected.filter((v) => v !== remove)
  return rest.length > 0 ? rest.join(',') : null
}
