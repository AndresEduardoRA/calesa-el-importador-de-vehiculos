'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  SlidersHorizontal,
} from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { FilterChips } from '@/components/ui/filters/filter-chips'
import { FilterPanel } from '@/components/ui/filters/filter-panel'
import { useFilterParams } from '@/components/ui/filters/use-filter-params'
import { useFilterMemory } from '@/components/ui/filters/use-filter-memory'
import {
  allFilterParams,
  buildActiveChips,
} from '@/components/ui/filters/build-active-chips'
import { cn } from '@/lib/utils'
import type {
  ActiveFilterChip,
  FilterGroupDef,
  FilterSortConfig,
} from '@/components/ui/filters/types'

const SEARCH_DEBOUNCE_MS = 350

/**
 * Estructura de filtrado de las listas grandes: sidebar plegable en desktop,
 * bottom-sheet en mobile, con la misma UX en ambos. Envuelve el listado, que
 * llega ya renderizado en el servidor por `children`.
 *
 * La URL es el único estado: escribe searchParams y el Server Component de la
 * página vuelve a consultar. Por eso convive con `PaginationBar` sin tocarla.
 */
export function FilterShell({
  groups,
  children,
  searchPlaceholder = 'Buscar…',
  searchParam = 'q',
  pageParam = 'page',
  sort,
  /** Clave de localStorage del plegado del sidebar (una por página). */
  storageKey,
  /** Contenido arriba del buscador (tabs, conmutadores de vista de la página). */
  toolbarTop,
  /** Contenido debajo de los chips, antes del listado (banners, avisos de la página). */
  toolbarExtra,
  /** Acción a la derecha del buscador (ej. "Nuevo"), fuera del flujo de refinar la lista. */
  searchTrailing,
}: {
  groups: FilterGroupDef[]
  children: React.ReactNode
  searchPlaceholder?: string
  searchParam?: string
  pageParam?: string
  sort?: FilterSortConfig | undefined
  storageKey: string
  toolbarTop?: React.ReactNode
  toolbarExtra?: React.ReactNode
  searchTrailing?: React.ReactNode
}) {
  const api = useFilterParams(groups, {
    searchParam,
    pageParam,
    ...(sort ? { sortParam: sort.param } : {}),
  })
  useFilterMemory(storageKey, api)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lsKey = `filters:${storageKey}:sidebar`

  // Preferencia de plegado. Se lee tras montar para no romper la hidratación.
  useEffect(() => {
    const stored = window.localStorage.getItem(lsKey)
    if (stored === 'closed') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSidebarOpen(false)
    }
  }, [lsKey])

  useEffect(() => {
    return () => {
      if (searchTimeout.current) {
        clearTimeout(searchTimeout.current)
      }
    }
  }, [])

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      window.localStorage.setItem(lsKey, prev ? 'closed' : 'open')
      return !prev
    })
  }, [lsKey])

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value
      if (searchTimeout.current) {
        clearTimeout(searchTimeout.current)
      }
      searchTimeout.current = setTimeout(
        () => api.set(searchParam, value || null),
        SEARCH_DEBOUNCE_MS,
      )
    },
    [api, searchParam],
  )

  const chips = useMemo(
    () => buildActiveChips(groups, api.get),
    [groups, api.get],
  )

  const clearAll = useCallback(() => {
    api.setMany(
      allFilterParams(groups).map((param) => ({ param, value: null })),
    )
  }, [api, groups])

  const removeChip = useCallback(
    (chip: ActiveFilterChip) => api.setMany(chip.clear),
    [api],
  )

  const panel = (
    <FilterPanel
      groups={groups}
      api={api}
      activeCount={chips.length}
      onClearAll={clearAll}
    />
  )

  // Una pantalla puede montar el shell solo por el buscador, el orden y el
  // `toolbarExtra` y no tener nada que filtrar (la raíz por tipo del explorador
  // de archivos lista un catálogo). Sin esto, las tres puertas al panel
  // —sidebar, botón de desplegarlo y botón de mobile— abren un panel vacío.
  const hasFilters = groups.length > 0

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      {/* Desktop: sidebar plegable. Sin `overflow` propio, para que el popover
          del date picker pueda salirse de la tarjeta en vez de recortarse. */}
      <aside
        className={cn(
          'hidden shrink-0 lg:block',
          sidebarOpen && hasFilters ? 'lg:w-64' : 'lg:w-0',
        )}
      >
        {sidebarOpen && hasFilters && (
          // `z-10`: sin esto, cualquier `position: relative` dentro del
          // listado (p.ej. el contenedor de imagen de cada card) pinta por
          // encima de este panel — ambos quedan en el mismo "stack level 0"
          // (posicionado, sin z-index) y gana el que aparece después en el
          // DOM. Un z-index positivo saca al panel (y su popover) de ese
          // empate sin tocar el z-index de las cards.
          <div className="card sticky top-4 z-10 p-4">
            <div className="mb-1 flex items-center gap-2">
              <SlidersHorizontal size={14} className="text-(--color-copper)" />
              <p className="text-sm font-semibold">Filtros</p>
              {chips.length > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--color-copper) px-1 text-xs font-semibold text-white">
                  {chips.length}
                </span>
              )}
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label="Ocultar filtros"
                className="btn btn-icon ml-auto h-7 w-7"
              >
                <PanelLeftClose size={14} />
              </button>
            </div>
            {panel}
          </div>
        )}
      </aside>

      <div className="min-w-0 flex-1 space-y-4">
        {toolbarTop}

        <div className="flex items-center gap-2">
          {!sidebarOpen && hasFilters && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Mostrar filtros"
              className={cn(
                'btn btn-secondary hidden h-11 shrink-0 px-3.5 lg:inline-flex',
                chips.length > 0 &&
                  'border-(--color-copper) text-(--color-copper)',
              )}
            >
              <PanelLeftOpen size={16} />
              {chips.length > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--color-copper) px-1 text-xs font-semibold text-white">
                  {chips.length}
                </span>
              )}
            </button>
          )}

          <div className="relative min-w-0 flex-1">
            <Search
              size={18}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
            />
            <input
              defaultValue={api.get(searchParam) ?? ''}
              placeholder={searchPlaceholder}
              className="input h-11 pl-10 text-[15px] shadow-theme-sm"
              onChange={handleSearchChange}
            />
          </div>

          {sort && (
            <select
              value={api.get(sort.param) ?? ''}
              onChange={(e) => api.set(sort.param, e.target.value || null)}
              aria-label={sort.label}
              className="select hidden h-11 w-auto shrink-0 sm:block"
            >
              <option value="">{sort.label}</option>
              {sort.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          )}

          {/* Mobile: abre el bottom-sheet */}
          {hasFilters && (
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className={cn(
                'btn btn-secondary relative h-11 shrink-0 px-3.5 lg:hidden',
                chips.length > 0 &&
                  'border-(--color-copper) text-(--color-copper)',
              )}
            >
              <SlidersHorizontal size={16} />
              <span className="hidden sm:inline">Filtros</span>
              {chips.length > 0 && (
                <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--color-copper) px-1 text-xs font-semibold text-white">
                  {chips.length}
                </span>
              )}
            </button>
          )}

          {/* Acción de crear: siempre al final de la fila, sea cual sea la
              combinación de sort/filtros presente en esta página — no forma
              parte de "refinar la lista", así que no compite por orden con
              esos controles. */}
          {searchTrailing}
        </div>

        {sort && (
          <select
            value={api.get(sort.param) ?? ''}
            onChange={(e) => api.set(sort.param, e.target.value || null)}
            aria-label={sort.label}
            className="select h-10 sm:hidden"
          >
            <option value="">{sort.label}</option>
            {sort.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}

        <FilterChips
          chips={chips}
          onRemove={removeChip}
          onClearAll={clearAll}
        />

        {toolbarExtra}

        {children}
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Filtros"
        side="bottom"
        footer={
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="btn btn-copper w-full"
          >
            Ver resultados
          </button>
        }
      >
        {panel}
      </Drawer>
    </div>
  )
}
