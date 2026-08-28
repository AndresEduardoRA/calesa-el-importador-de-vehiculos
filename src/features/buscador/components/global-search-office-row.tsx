'use client'

import { Building2 } from 'lucide-react'
import { cn, fmtUsd } from '@/lib/utils'
import { catalogOfficeHref } from '@/features/buscador/lib/result-href'
import { catalogOfficeRowId } from '@/features/buscador/lib/flatten-navigable-rows'
import { GlobalSearchRowShell } from '@/features/buscador/components/global-search-row-shell'
import type { OfficeStatus } from '@/features/catalogo/types'
import type { GlobalSearchOfficeVehicle } from '@/features/buscador/types'

/**
 * `office-vehicle-card.tsx` tiene su propio `STATUS_LABEL`/`STATUS_CLASS`,
 * pero son locales a ese archivo, no un export de `catalogo` — por la
 * dirección de dependencias del repo (CLAUDE.md), se define acá un mapeo
 * propio y chico en vez de importar el interno de otra feature. `OfficeStatus`
 * tiene 4 valores + sin default real, así que aplica la regla de badges:
 * `sold` cerrado bien (verde), `withdrawn` negativo (rojo), `reserved`
 * informativo/en curso (azul), `available` sin color (estado por defecto).
 */
const OFFICE_STATUS_LABEL: Record<OfficeStatus, string> = {
  available: 'Disponible',
  reserved: 'Reservado',
  sold: 'Vendido',
  withdrawn: 'Retirado',
}
const OFFICE_STATUS_BADGE: Record<OfficeStatus, string | null> = {
  available: null,
  reserved: 'badge-copper',
  sold: 'badge-pine',
  withdrawn: 'badge-rust',
}

export function GlobalSearchOfficeRow({
  item,
  active,
  onNavigate,
}: {
  item: GlobalSearchOfficeVehicle
  active: boolean
  onNavigate: () => void
}) {
  const status = (item.status as OfficeStatus | undefined) ?? 'available'
  const badgeClass = OFFICE_STATUS_BADGE[status]

  return (
    <GlobalSearchRowShell
      rowId={catalogOfficeRowId(item.id)}
      href={catalogOfficeHref(item.id)}
      active={active}
      imageUrl={item.image_url}
      icon={<Building2 size={16} />}
      title={item.title}
      onNavigate={onNavigate}
      subtitle={
        <span className="flex items-center gap-1.5">
          <span>
            {[item.brand, item.model, item.year ?? undefined]
              .filter(Boolean)
              .join(' ')}
          </span>
          <span>· {fmtUsd(item.price_usd)}</span>
          <span className={cn('badge', badgeClass)}>
            {OFFICE_STATUS_LABEL[status]}
          </span>
        </span>
      }
    />
  )
}
