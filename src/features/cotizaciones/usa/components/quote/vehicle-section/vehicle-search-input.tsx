'use client'

import { useState, useRef } from 'react'
import { FileText, Loader2, PenLine } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  isAuctionUrl,
  isCopartLot,
  toCopartUrl,
} from '@/features/cotizaciones/usa/utils/url'
import type { LinkedVehicle } from '@/features/cotizaciones/usa/types'
import type { SearchResult } from './types'

/** Input estilo XCell azul con dropdown de resultados (BD + acciones Copart/manual). */
export function VehicleSearchInput({
  title,
  onTitleChange,
  inputRef,
  linkedVehicle,
  searchResults,
  isSearching,
  onSelectVehicle,
  onStartScrapingLot,
  onOpenManual,
  onSaveTitleOnly,
}: {
  title: string
  onTitleChange: (value: string) => void
  inputRef: React.RefObject<HTMLInputElement | null>
  linkedVehicle: LinkedVehicle | null
  searchResults: SearchResult[]
  isSearching: boolean
  onSelectVehicle: (vehicle: SearchResult) => void
  onStartScrapingLot?: ((url: string) => void) | undefined
  onOpenManual: () => void
  onSaveTitleOnly: () => void
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  const trimmed = title.trim()
  const isUrl = isAuctionUrl(trimmed)
  const hasValue = title.length > 0
  const showDropdown =
    dropdownOpen && !linkedVehicle && trimmed.length >= 2 && !isUrl
  const hasDropdownContent =
    isSearching || searchResults.length > 0 || trimmed.length >= 2

  function handleBlur(e: React.FocusEvent) {
    if (dropdownRef.current?.contains(e.relatedTarget as Node)) {
      return
    }
    setDropdownOpen(false)
  }

  return (
    <div className="relative">
      {/* XCell-style container */}
      <div
        className={cn(
          'group relative flex h-11 w-full items-center rounded-md border transition-colors',
          'border-blue-300/70 bg-blue-50 hover:bg-blue-100',
          'dark:border-blue-700/50 dark:bg-blue-900/25 dark:hover:bg-blue-900/35',
          'hover:border-(--color-copper) focus-within:border-(--color-copper)',
          'focus-within:ring-1 focus-within:ring-(--color-copper)',
        )}
      >
        {/* Floating label */}
        <span
          className={cn(
            'pointer-events-none absolute left-3 z-10 inline-block select-none overflow-hidden text-ellipsis whitespace-nowrap rounded-sm leading-none transition-all duration-200 ease-out',
            hasValue
              ? 'top-0 max-w-[88%] -translate-y-1/2 bg-(--color-surface) px-1 text-[11px] font-medium text-(--color-copper)'
              : cn(
                  'top-1/2 max-w-[58%] -translate-y-1/2 text-sm text-(--color-ink-soft)',
                  'group-hover:top-0 group-hover:max-w-[88%] group-hover:-translate-y-1/2 group-hover:bg-(--color-surface) group-hover:px-1 group-hover:text-[11px] group-hover:font-medium group-hover:text-(--color-copper)',
                  'group-focus-within:top-0 group-focus-within:max-w-[88%] group-focus-within:-translate-y-1/2 group-focus-within:bg-(--color-surface) group-focus-within:px-1 group-focus-within:text-[11px] group-focus-within:font-medium group-focus-within:text-(--color-copper)',
                ),
          )}
        >
          Título
        </span>

        <input
          ref={inputRef}
          type="text"
          className="h-full w-full rounded-md bg-transparent pl-3 pr-3 text-sm font-medium outline-none"
          placeholder={
            dropdownOpen || hasValue
              ? 'Ej. 2023 Toyota Camry SE, lote 12345678…'
              : ''
          }
          value={title}
          onChange={(e) => {
            onTitleChange(e.target.value)
            setDropdownOpen(true)
          }}
          onFocus={() => setDropdownOpen(true)}
          onBlur={handleBlur}
        />
      </div>

      {/* Dropdown de resultados */}
      {showDropdown && hasDropdownContent && (
        <div
          ref={dropdownRef}
          className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-(--color-line) bg-(--color-surface) shadow-lg"
        >
          {isSearching && (
            <div className="flex items-center gap-2 px-3 py-2.5 text-sm text-(--color-ink-soft)">
              <Loader2 size={13} className="animate-spin" />
              Buscando…
            </div>
          )}

          {!isSearching && searchResults.length > 0 && (
            <ul>
              {searchResults.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onSelectVehicle(v)
                      setDropdownOpen(false)
                    }}
                    className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-(--color-surface-2)"
                  >
                    {v.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={v.image_url}
                        alt=""
                        className="h-9 w-14 shrink-0 rounded object-cover"
                      />
                    ) : (
                      <div className="h-9 w-14 shrink-0 rounded bg-(--color-surface-2)" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{v.name}</p>
                      <p className="text-xs text-(--color-ink-soft)">
                        Lote {v.lot}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!isSearching &&
            searchResults.length === 0 &&
            trimmed.length >= 2 && (
              <div className="space-y-1.5 p-2">
                <p className="px-1 text-xs text-(--color-ink-soft)">
                  Sin coincidencias en la BD
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {isCopartLot(trimmed) && onStartScrapingLot && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onStartScrapingLot(toCopartUrl(trimmed))
                        setDropdownOpen(false)
                      }}
                      className="btn btn-copper btn-sm gap-1.5"
                    >
                      <FileText size={13} />
                      Buscar datos en Copart
                    </button>
                  )}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onOpenManual()
                      setDropdownOpen(false)
                    }}
                    className="btn btn-ghost btn-sm gap-1.5"
                  >
                    <PenLine size={13} />
                    Crear vehículo manualmente
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onSaveTitleOnly()
                      setDropdownOpen(false)
                    }}
                    className="btn btn-ghost btn-sm"
                  >
                    Guardar solo el título
                  </button>
                </div>
              </div>
            )}
        </div>
      )}
    </div>
  )
}
