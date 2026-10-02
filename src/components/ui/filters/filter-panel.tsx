'use client'

import { FilterGroup } from '@/components/ui/filters/filter-group'
import {
  BoolField,
  DateRangeField,
  MultiField,
  RangeField,
  SingleField,
  TextField,
} from '@/components/ui/filters/fields'
import { activeCountForGroup } from '@/components/ui/filters/build-active-chips'
import type { FilterGroupDef } from '@/components/ui/filters/types'
import type { FilterParamsApi } from '@/components/ui/filters/use-filter-params'

/**
 * Cuerpo del panel: los accordions del esquema. Lo comparten el sidebar de
 * desktop y el bottom-sheet de mobile, así que la UX es idéntica en ambos.
 */
export function FilterPanel({
  groups,
  api,
  activeCount,
  onClearAll,
}: {
  groups: FilterGroupDef[]
  api: FilterParamsApi
  activeCount: number
  onClearAll: () => void
}) {
  return (
    <div>
      {groups.map((group) => (
        <FilterGroup
          key={group.id}
          label={group.label}
          activeCount={activeCountForGroup(group, api.get)}
          defaultOpen={group.defaultOpen ?? false}
        >
          <div className="space-y-3.5">
            {group.fields.map((field) => {
              const showLabel =
                group.fields.length > 1 || field.label !== group.label
              return (
                <div key={fieldKey(field.kind, field)}>
                  {showLabel && (
                    <p className="mb-1.5 text-xs font-medium text-(--color-ink-faint)">
                      {field.label}
                    </p>
                  )}
                  {field.kind === 'multi' && (
                    <MultiField
                      field={field}
                      selected={api.getList(field.param)}
                      onToggle={(value) => api.toggle(field.param, value)}
                    />
                  )}
                  {field.kind === 'single' && (
                    <SingleField
                      field={field}
                      value={api.get(field.param)}
                      onChange={(next) => api.set(field.param, next)}
                    />
                  )}
                  {field.kind === 'bool' && (
                    <BoolField
                      field={field}
                      value={api.get(field.param)}
                      onChange={(next) => api.set(field.param, next)}
                    />
                  )}
                  {field.kind === 'text' && (
                    <TextField
                      // Remonta cuando el param cambia desde fuera (chip
                      // removido / limpiar todo).
                      key={api.get(field.param) ?? ''}
                      field={field}
                      value={api.get(field.param) ?? ''}
                      onCommit={(next) => api.set(field.param, next)}
                    />
                  )}
                  {field.kind === 'range' && (
                    <RangeField
                      // Remonta cuando los params cambian desde fuera
                      // (chip removido / limpiar todo).
                      key={`${api.get(field.minParam) ?? ''}|${api.get(field.maxParam) ?? ''}`}
                      field={field}
                      min={api.get(field.minParam) ?? ''}
                      max={api.get(field.maxParam) ?? ''}
                      onCommit={api.setMany}
                    />
                  )}
                  {field.kind === 'date-range' && (
                    <DateRangeField
                      field={field}
                      from={api.get(field.fromParam) ?? ''}
                      to={api.get(field.toParam) ?? ''}
                      onCommit={api.setMany}
                    />
                  )}
                </div>
              )
            })}
          </div>
        </FilterGroup>
      ))}

      {activeCount > 0 && (
        <button
          type="button"
          onClick={onClearAll}
          className="btn btn-secondary btn-sm mt-4 w-full"
        >
          Limpiar filtros
        </button>
      )}
    </div>
  )
}

/** Clave estable de un campo dentro del grupo (su primer param). */
function fieldKey(
  kind: string,
  field: FilterGroupDef['fields'][number],
): string {
  if (field.kind === 'range') {
    return `${kind}:${field.minParam}`
  }
  if (field.kind === 'date-range') {
    return `${kind}:${field.fromParam}`
  }
  return `${kind}:${field.param}`
}
