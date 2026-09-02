'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { QuotePickerListShell } from '@/features/cotizaciones/components/quote-picker-list-shell'
import {
  fetchOfficeCatalogVehicles,
  OFFICE_CATALOG_VEHICLES_PAGE_SIZE,
} from '@/features/catalogo/queries/office-vehicles.client'
import type { OfficeVehicleCard } from '@/features/catalogo/types'
import { OfficeCatalogCard } from './office-catalog-card'

/**
 * Catálogo Oficina navegable, fundido en la tab del drawer. Búsqueda y
 * paginación son **server-side** (`fetchOfficeCatalogVehicles`, 10 por
 * página) — calco de `CatalogPickerList` (China), sin categorías (Oficina no
 * las tiene): el buscador vive en `CatalogTab` (prop `q`, controlada); el
 * vinculado vive en el header fijo de la card y la paginación en el footer —
 * solo las filas scrollean.
 */
export function CatalogPickerList({
  q,
  selectedVehicle,
  onSelect,
  onOpenDetail,
  onEditSelected,
  onUnlink,
  live,
  refreshToken = 0,
}: {
  q: string
  selectedVehicle: OfficeVehicleCard | null
  onSelect: (vehicle: OfficeVehicleCard) => void
  onOpenDetail: (vehicle: OfficeVehicleCard) => void
  onEditSelected?: (() => void) | undefined
  onUnlink: () => void
  live: boolean
  /** Se incrementa desde fuera para volver a pedir la página (tras crear/editar). */
  refreshToken?: number
}) {
  const [page, setPage] = useState(1)
  // Un cambio de búsqueda (prop controlada por CatalogTab) vuelve a página 1.
  const [prevQ, setPrevQ] = useState(q)
  if (q !== prevQ) {
    setPrevQ(q)
    setPage(1)
  }

  const [rows, setRows] = useState<OfficeVehicleCard[]>([])
  const [total, setTotal] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    fetchOfficeCatalogVehicles({ q, page })
      .then((res) => {
        if (!active) {
          return
        }
        setRows(res.rows)
        setTotal(res.total)
        setError(false)
        setLoaded(true)
      })
      .catch(() => {
        if (active) {
          setError(true)
          setLoaded(true)
        }
      })
    return () => {
      active = false
    }
  }, [q, page, refreshToken])

  const totalPages = Math.max(
    1,
    Math.ceil(total / OFFICE_CATALOG_VEHICLES_PAGE_SIZE),
  )
  const visibleRows = rows.filter((v) => v.id !== selectedVehicle?.id)

  return (
    <QuotePickerListShell
      {...(selectedVehicle
        ? {
            header: (
              <OfficeCatalogCard
                vehicle={selectedVehicle}
                selected
                live={live}
                onSelect={() => {}}
                onOpenDetail={() => onOpenDetail(selectedVehicle)}
                onEditVehicle={onEditSelected}
                onUnlinkVehicle={onUnlink}
              />
            ),
          }
        : {})}
      footer={
        <SimplePagination
          page={page}
          totalPages={totalPages}
          onChange={setPage}
        />
      }
    >
      {!loaded ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-(--color-ink-soft)">
          <Loader2 size={15} className="animate-spin" /> Cargando…
        </div>
      ) : error ? (
        <p className="py-10 text-center text-sm text-(--color-rust)">
          No se pudo cargar el catálogo.
        </p>
      ) : visibleRows.length === 0 ? (
        <p className="py-10 text-center text-sm text-(--color-ink-faint)">
          {q.trim()
            ? 'Sin coincidencias en el catálogo.'
            : 'El catálogo Oficina está vacío.'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {visibleRows.map((v) => (
            <OfficeCatalogCard
              key={v.id}
              vehicle={v}
              live={live}
              onSelect={() => onSelect(v)}
              onOpenDetail={() => onOpenDetail(v)}
            />
          ))}
        </div>
      )}
    </QuotePickerListShell>
  )
}
