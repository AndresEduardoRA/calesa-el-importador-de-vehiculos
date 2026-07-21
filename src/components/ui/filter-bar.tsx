'use client'

import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { Modal } from '@/components/ui/modal'
import { contrastText, cn } from '@/lib/utils'
import type { VehicleState } from '@/types/database'

interface ExtraFilter {
  param: string
  label: string
  options: { value: string; label: string }[]
}

export function FilterBar({
  states,
  placeholder = 'Buscar…',
  extraFilters,
  searchParam = 'q',
  pageParam = 'page',
}: {
  states?: Pick<VehicleState, 'id' | 'name' | 'color'>[] | undefined
  placeholder?: string | undefined
  extraFilters?: ExtraFilter[] | undefined
  /** Nombre del query param de búsqueda (default: "q"). */
  searchParam?: string
  /** Nombre del query param de página a resetear al filtrar (default: "page").
   *  Permite varios FilterBar/PaginationBar independientes en la misma ruta. */
  pageParam?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)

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

  const activeState = states?.length
    ? states.find((s) => s.id === params.get('estado'))
    : undefined

  const activeExtra = (extraFilters ?? []).flatMap((f) => {
    const value = params.get(f.param)
    const option = value ? f.options.find((o) => o.value === value) : undefined
    return option ? [{ filter: f, option }] : []
  })

  const activeCount = (activeState ? 1 : 0) + activeExtra.length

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
            onChange={(e) => {
              const v = e.target.value
              if (searchTimeout.current) {
                clearTimeout(searchTimeout.current)
              }
              searchTimeout.current = setTimeout(
                () => setParam(searchParam, v || null),
                350,
              )
            }}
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
            onClick={() => {
              if (activeState) {
                setParam('estado', null)
              }
              activeExtra.forEach(({ filter }) => setParam(filter.param, null))
            }}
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
            <FilterGroup label="Estado">
              <button
                onClick={() => setParam('estado', null)}
                className="badge"
                style={
                  !activeState
                    ? {
                        background: 'var(--color-ink)',
                        color: 'var(--color-paper)',
                        borderColor: 'var(--color-ink)',
                      }
                    : undefined
                }
              >
                Todos
              </button>
              {states.map((s) => (
                <button
                  key={s.id}
                  onClick={() =>
                    setParam('estado', activeState?.id === s.id ? null : s.id)
                  }
                  className="badge"
                  style={
                    activeState?.id === s.id
                      ? {
                          background: s.color,
                          color: '#fff',
                          borderColor: s.color,
                        }
                      : undefined
                  }
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: s.color }}
                  />
                  {s.name}
                </button>
              ))}
            </FilterGroup>
          )}

          {extraFilters?.map((f) => {
            const activeVal = params.get(f.param)
            return (
              <FilterGroup key={f.param} label={f.label}>
                <button
                  onClick={() => setParam(f.param, null)}
                  className="badge"
                  style={
                    !activeVal
                      ? {
                          background: 'var(--color-ink)',
                          color: 'var(--color-paper)',
                          borderColor: 'var(--color-ink)',
                        }
                      : undefined
                  }
                >
                  Todos
                </button>
                {f.options.map((o) => (
                  <button
                    key={o.value}
                    onClick={() =>
                      setParam(f.param, activeVal === o.value ? null : o.value)
                    }
                    className="badge"
                    style={
                      activeVal === o.value
                        ? {
                            background: 'var(--color-copper)',
                            color: '#fff',
                            borderColor: 'var(--color-copper)',
                          }
                        : undefined
                    }
                  >
                    {o.label}
                  </button>
                ))}
              </FilterGroup>
            )
          })}

          {activeCount > 0 && (
            <button
              type="button"
              onClick={() => {
                if (activeState) {
                  setParam('estado', null)
                }
                activeExtra.forEach(({ filter }) =>
                  setParam(filter.param, null),
                )
              }}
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
