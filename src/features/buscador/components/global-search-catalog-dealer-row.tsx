'use client'

import { Handshake } from 'lucide-react'
import { catalogDealerHref } from '@/features/buscador/lib/result-href'
import { catalogDealerRowId } from '@/features/buscador/lib/flatten-navigable-rows'
import { GlobalSearchRowShell } from '@/features/buscador/components/global-search-row-shell'
import type { GlobalSearchCatalogDealer } from '@/features/buscador/types'

/**
 * Una ficha del catálogo dealer. Muestra lo mismo que la lista de `/vehiculos?origen=dealer` sin el precio: título,
 * marca, modelo y año, con su portada (o el ícono si no tiene fotos: nunca un `<img>` roto).
 */
export function GlobalSearchCatalogDealerRow({
  item,
  active,
  onNavigate,
}: {
  item: GlobalSearchCatalogDealer
  active: boolean
  onNavigate: () => void
}) {
  return (
    <GlobalSearchRowShell
      rowId={catalogDealerRowId(item.id)}
      href={catalogDealerHref(item.id)}
      active={active}
      imageUrl={item.cover_url}
      icon={<Handshake size={16} />}
      title={item.title}
      onNavigate={onNavigate}
      subtitle={[item.brand, item.model, item.year ?? undefined]
        .filter(Boolean)
        .join(' ')}
    />
  )
}
