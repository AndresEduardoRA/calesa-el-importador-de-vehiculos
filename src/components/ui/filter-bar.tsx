'use client'

import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Modal } from '@/components/ui/modal'
import { contrastText, cn } from '@/lib/utils'
import type { VehicleState } from '@/types/database'

const SEARCH_DEBOUNCE_MS = 350

const ALL_ACTIVE_STYLE: React.CSSProperties = {
  background: 'var(--color-ink)',
  color: 'var(--color-paper)',
  borderColor: 'var(--color-ink)',
}

const COPPER_ACTIVE_STYLE: React.CSSProperties = {
  background: 'var(--color-copper)',
  color: '#fff',
  borderColor: 'var(--color-copper)',
}

interface FilterOption {
  value: string
  label: string
  color?: string
}

interface ExtraFilter {
  param: string
  label: string
  options: { value: string; label: string }[]
}

interface FilterBarProps {
  states?: Pick<VehicleState, 'id' | 'name' | 'color'>[] | undefined
  placeholder?: string | undefined
  extraFilters?: ExtraFilter[] | undefined
  /** Nombre del query param de búsqueda (default: "q"). */
  searchParam?: string
  /** Nombre del query param de página a resetear al filtrar (default: "page").
   *  Permite varios FilterBar/PaginationBar independientes en la misma ruta. */
  pageParam?: string
}

export function FilterBar({
  states,
  placeholder = 'Buscar…',
  extraFilters,
  searchParam = 'q',
  pageParam = 'page',
}: FilterBarProps) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Evita que un debounce pendiente navegue después de desmontar.
  useEffect(() => {
    return () => {
      if (searchTimeout.current) {
        clearTimeout(searchTimeout.current)
      }
    }
  }, [])

  const setParam = useCallback(
    (key: string, value: string | null) => {
      const next = new URLSearchParams(params.toString())
      if (value) {
        next.set(key, value)
      } else {
        next.delete(key)
      }
      next.delete(pageParam)
      router.push(`${pathname}?${next.toString()}`)
    },
    [params, pathname, router, pageParam],
  )

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value
      if (searchTimeout.current) {
        clearTimeout(searchTimeout.current)
      }
      searchTimeout.current = setTimeout(
        () => setParam(searchParam, value || null),
        SEARCH_DEBOUNCE_MS,
      )
    },
    [searchParam, setParam],
  )

  const activeState = states?.length
    ? states.find((s) => s.id === params.get('estado'))
    : undefined

  const activeExtra = (extraFilters ?? []).flatMap((f) => {
    const value = params.get(f.param)
    const option = value ? f.options.find((o) => o.value === value) : undefined
    return option ? [{ filter: f, option }] : []
  })

  const activeCount = (activeState ? 1 : 0) + activeExtra.length

  const clearAll = useCallback(() => {
    if (activeState) {
      setParam('estado', null)
    }
    activeExtra.forEach(({ filter }) => setParam(filter.param, null))
  }, [activeState, activeExtra, setParam])

  return (
    <div className="space-y-2.5">
      {/* Buscador: protagonista, siempre visible y dominante */}
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            size={18}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            defaultValue={params.get(searchParam) ?? ''}
            placeholder={placeholder}
            className="input h-11 pl-10 text-[15px] shadow-theme-sm"
            onChange={handleSearchChange}
          />
        </div>

        {(states?.length || extraFilters?.length) && (
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            className={cn(
              'btn btn-secondary relative h-11 shrink-0 px-3.5',
              activeCount > 0 &&
                'border-(--color-copper) text-(--color-copper)',
            )}
          >
            <SlidersHorizontal size={16} />
            <span className="hidden sm:inline">Filtros</span>
            {activeCount > 0 && (
              <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--color-copper) px-1 text-xs font-semibold text-white">
                {activeCount}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Filtros activos: siempre visibles como chips removibles, aunque el resto esté oculto */}
      {activeCount > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeState && (
            <ActiveChip
              label={activeState.name}
              style={{
                background: activeState.color,
                color: contrastText(activeState.color),
              }}
              onRemove={() => setParam('estado', null)}
            />
          )}
          {activeExtra.map(({ filter, option }) => (
            <ActiveChip
              key={filter.param}
              label={`${filter.label}: ${option.label}`}
              onRemove={() => setParam(filter.param, null)}
            />
          ))}
          <button
            type="button"
            onClick={clearAll}
            className="px-1.5 text-xs font-medium text-(--color-ink-faint) underline-offset-2 hover:text-(--color-copper) hover:underline"
          >
            Limpiar todo
          </button>
        </div>
      )}

      <Modal
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filtros"
        size="sm"
      >
        <div className="space-y-5">
          {states && states.length > 0 && (
            <FilterOptionsGroup
              label="Estado"
              options={states.map((s) => ({
                value: s.id,
                label: s.name,
                color: s.color,
              }))}
              activeValue={activeState?.id ?? null}
              activeStyle={(color) => ({
                background: color,
                color: '#fff',
                borderColor: color,
              })}
              onChange={(value) => setParam('estado', value)}
            />
          )}

          {extraFilters?.map((f) => (
            <FilterOptionsGroup
              key={f.param}
              label={f.label}
              options={f.options}
              activeValue={params.get(f.param)}
              activeStyle={() => COPPER_ACTIVE_STYLE}
              onChange={(value) => setParam(f.param, value)}
            />
          ))}

          {activeCount > 0 && (
            <button
              type="button"
              onClick={clearAll}
              className="btn btn-secondary w-full"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </Modal>
    </div>
  )
}

/** Grupo "Todos" + opciones de un filtro de valor único (Estado o `extraFilters`). */
function FilterOptionsGroup({
  label,
  options,
  activeValue,
  activeStyle,
  onChange,
}: {
  label: string
  options: FilterOption[]
  activeValue: string | null
  activeStyle: (color?: string) => React.CSSProperties
  onChange: (value: string | null) => void
}) {
  return (
    <FilterGroup label={label}>
      <button
        onClick={() => onChange(null)}
        className="badge"
        style={!activeValue ? ALL_ACTIVE_STYLE : undefined}
      >
        Todos
      </button>
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(activeValue === o.value ? null : o.value)}
          className="badge"
          style={activeValue === o.value ? activeStyle(o.color) : undefined}
        >
          {o.color && (
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: o.color }}
            />
          )}
          {o.label}
        </button>
      ))}
    </FilterGroup>
  )
}

function FilterGroup({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div>
      <p className="label mb-2">{label}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  )
}

function ActiveChip({
  label,
  onRemove,
  style,
}: {
  label: string
  onRemove: () => void
  style?: React.CSSProperties
}) {
  return (
    <span
      className="badge border-transparent pl-2.5 pr-1.5"
      style={
        style ?? {
          background: 'var(--color-copper-soft)',
          color: 'var(--color-copper-dark)',
        }
      }
    >
      {label}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Quitar filtro ${label}`}
        className="ml-0.5 rounded-full p-0.5 hover:bg-black/10"
      >
        <X size={11} />
      </button>
    </span>
  )
}
