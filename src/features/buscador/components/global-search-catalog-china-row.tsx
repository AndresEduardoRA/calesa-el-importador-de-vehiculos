'use client'

import { Ship } from 'lucide-react'
import { catalogChinaHref } from '@/features/buscador/lib/result-href'
import { catalogChinaRowId } from '@/features/buscador/lib/flatten-navigable-rows'
import { GlobalSearchRowShell } from '@/features/buscador/components/global-search-row-shell'
import type { GlobalSearchCatalogVehicle } from '@/features/buscador/types'

export function GlobalSearchCatalogChinaRow({
  item,
  active,
  onNavigate,
}: {
  item: GlobalSearchCatalogVehicle
  active: boolean
  onNavigate: () => void
}) {
  return (
    <GlobalSearchRowShell
      rowId={catalogChinaRowId(item.id)}
      href={catalogChinaHref(item.id)}
      active={active}
      imageUrl={item.image_url}
      icon={<Ship size={16} />}
      title={item.description}
      onNavigate={onNavigate}
      subtitle={
        <span className="flex items-center gap-1.5">
          <span>
            {[item.model, item.year ?? undefined].filter(Boolean).join(' · ')}
          </span>
          {!item.is_active && (
            <span className="badge badge-rust">Inactivo</span>
          )}
        </span>
      }
    />
  )
}
