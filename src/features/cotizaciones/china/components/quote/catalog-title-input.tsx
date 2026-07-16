'use client'

import { useMemo, useRef, useState } from 'react'
import {
  Eye,
  Pencil,
  Plus,
  Search,
  Ship,
  User,
  UserCheck,
  X,
} from 'lucide-react'
import { cn, fmtUsd } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import type { CatalogVehicle } from '@/types/database'
import type {
  ChinaKind,
  SelectedLead,
} from '@/features/cotizaciones/china/types'

// ─────────────────────────────────────────────────────────────────────────────
// Título inteligente: buscador sobre el catálogo + toolbar (cliente/preview)
// ─────────────────────────────────────────────────────────────────────────────

export function CatalogTitleInput({
  title,
  onTitleChange,
  vehicles,
  selectedVehicle,
  onSelectVehicle,
  onUnlink,
  onBrowse,
  canManageCatalog,
  onCreate,
  onEdit,
  kind,
  onToggleKind,
  selectedLead,
  onOpenClient,
  onShowPreview,
}: {
  title: string
  onTitleChange: (t: string) => void
  vehicles: CatalogVehicle[]
  selectedVehicle: CatalogVehicle | null
  onSelectVehicle: (v: CatalogVehicle) => void
  onUnlink: () => void
  onBrowse: () => void
  canManageCatalog: boolean
  onCreate: () => void
  onEdit: () => void
  kind: ChinaKind
  onToggleKind: () => void
  selectedLead: SelectedLead
  onOpenClient: () => void
  onShowPreview: () => void
}) {
  const [open, setOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const live = useLive()

  const q = title.trim().toLowerCase()
  const results = useMemo(() => {
    if (q.length < 2) {
      return []
    }
    return vehicles
      .filter(
        (v) =>
          v.description.toLowerCase().includes(q) ||
          (v.model ?? '').toLowerCase().includes(q),
      )
      .slice(0, 8)
  }, [q, vehicles])

  const hasValue = title.length > 0
  const showDropdown = open && !selectedVehicle && q.length >= 2

  function handleBlur(e: React.FocusEvent) {
    if (dropdownRef.current?.contains(e.relatedTarget as Node)) {
      return
    }
    setOpen(false)
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        {/* Switch preventa / final — oculto en live */}
        {!live && (
          <button
            type="button"
            onClick={onToggleKind}
            className={cn(
              'mr-auto flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
              kind === 'preliminary'
                ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-400'
                : 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-400',
            )}
          >
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                kind === 'preliminary' ? 'bg-blue-500' : 'bg-green-500',
              )}
            />
            <span>{kind === 'preliminary' ? 'Preventa' : 'Final'}</span>
          </button>
        )}

        {/* Asignar/quitar cliente — oculto en live */}
        {!live && (
          <button
            type="button"
            onClick={onOpenClient}
            className={cn(
              'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
              selectedLead
                ? 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-400'
                : 'border-orange-300 bg-orange-50 text-orange-600 dark:border-orange-700 dark:bg-orange-900/20 dark:text-orange-400',
            )}
          >
            {selectedLead ? <UserCheck size={14} /> : <User size={14} />}
            <span className="max-w-35 truncate">
              {selectedLead ? selectedLead.name : 'Sin cliente'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onBrowse}
          className="flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1.5 text-sm font-medium transition-colors hover:bg-(--color-surface)"
        >
          <Ship size={14} /> Examinar catálogo
        </button>

        {canManageCatalog && (
          <button
            type="button"
            onClick={onCreate}
            className="flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1.5 text-sm font-medium transition-colors hover:bg-(--color-surface)"
          >
            <Plus size={14} /> Crear en catálogo
          </button>
        )}

        <button
          type="button"
          onClick={onShowPreview}
          className="flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1.5 text-sm font-medium transition-colors hover:bg-(--color-surface)"
        >
          <Eye size={14} /> Preview
        </button>
      </div>

      {/* Input estilo XCell azul + dropdown */}
      <div className="relative">
        <div
          className={cn(
            'group relative flex h-11 w-full items-center rounded-md border transition-colors',
            'border-blue-300/70 bg-blue-50 hover:bg-blue-100',
            'dark:border-blue-700/50 dark:bg-blue-900/25 dark:hover:bg-blue-900/35',
            'hover:border-(--color-copper) focus-within:border-(--color-copper)',
            'focus-within:ring-1 focus-within:ring-(--color-copper)',
          )}
        >
          <span
            className={cn(
              'pointer-events-none absolute left-3 z-10 inline-block select-none overflow-hidden text-ellipsis whitespace-nowrap rounded-sm leading-none transition-all duration-200 ease-out',
              hasValue
                ? 'top-0 max-w-[88%] -translate-y-1/2 bg-(--color-surface) px-1 text-[11px] font-medium text-(--color-copper)'
                : 'top-1/2 max-w-[58%] -translate-y-1/2 translate-x-6 text-sm text-(--color-ink-soft)',
            )}
          >
            Título / buscar en catálogo
          </span>
          <Search
            size={14}
            className="ml-3 shrink-0 text-(--color-ink-faint)"
          />
          <input
            type="text"
            className="h-full w-full rounded-md bg-transparent px-2 text-sm font-medium outline-none"
            placeholder={hasValue ? 'Ej. BYD Song Plus, Toyota…' : ''}
            value={title}
            onChange={(e) => {
              onTitleChange(e.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onBlur={handleBlur}
          />
          {selectedVehicle && canManageCatalog && (
            <button
              type="button"
              onClick={onEdit}
              title="Editar ítem del catálogo"
              className="mr-1 shrink-0 rounded p-1 text-(--color-ink-faint) hover:bg-(--color-copper)/10 hover:text-(--color-copper)"
            >
              <Pencil size={14} />
            </button>
          )}
          {selectedVehicle && (
            <button
              type="button"
              onClick={onUnlink}
              title="Desvincular del catálogo"
              className="mr-1.5 shrink-0 rounded p-1 text-(--color-ink-faint) hover:bg-(--color-rust)/10 hover:text-(--color-rust)"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {showDropdown && (
          <div
            ref={dropdownRef}
            className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-(--color-line) bg-(--color-surface) shadow-lg"
          >
            {results.length > 0 ? (
              <ul>
                {results.map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onSelectVehicle(v)
                        setOpen(false)
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-(--color-surface-2)"
                    >
                      <span className="min-w-0 truncate text-sm font-medium">
                        {v.description}
                      </span>
                      <span className="shrink-0 text-xs text-(--color-ink-soft)">
                        {v.purchase_price_china != null
                          ? fmtUsd(v.purchase_price_china)
                          : '—'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-1.5 p-2">
                <p className="px-1 text-xs text-(--color-ink-soft)">
                  Sin coincidencias en el catálogo.
                </p>
                {canManageCatalog && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onCreate()
                      setOpen(false)
                    }}
                    className="btn btn-ghost btn-sm gap-1.5"
                  >
                    <Plus size={13} /> Crear en catálogo
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {selectedVehicle && (
        <p className="mt-2 text-xs text-(--color-ink-faint)">
          Vinculado al catálogo · el título y la compra son editables.
        </p>
      )}
    </div>
  )
}
