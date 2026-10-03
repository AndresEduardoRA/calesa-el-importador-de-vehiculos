'use client'

import { Briefcase } from 'lucide-react'
import { SearchCombobox } from '@/components/ui/search-combobox'
import { searchPartProjects } from '../../actions/stock-actions'
import type { ProjectChoice } from '../../types'

/**
 * Selector de búsqueda de proyectos de repuestos abiertos (destino de un sobrante):
 * sobre `searchPartProjects`, por la RLS de quien busca. `kind` separa los
 * proyectos de un vehículo de las ventas sueltas; `excludeId` saca el de origen.
 */
export function PartProjectCombobox({
  value,
  onChange,
  kind,
  excludeId,
  ariaLabel,
}: {
  value: ProjectChoice | null
  onChange: (v: ProjectChoice | null) => void
  kind: 'vehicle' | 'loose_sale'
  excludeId: string | null
  ariaLabel: string
}) {
  const loose = kind === 'loose_sale'
  return (
    <div aria-label={ariaLabel} role="group">
      <SearchCombobox<ProjectChoice, ProjectChoice>
        value={value}
        onChange={onChange}
        minChars={0}
        onSearch={async (query, offset) => {
          const res = await searchPartProjects(query, offset, kind, excludeId)
          return { items: res.projects, hasMore: res.hasMore }
        }}
        toValue={(p) => p}
        renderItem={(p) => (
          <span className="flex flex-col">
            <span className="font-medium">{p.label}</span>
            <span className="text-[12px] text-(--color-ink-faint)">
              Cliente: {p.clientName}
            </span>
          </span>
        )}
        getTriggerLabel={(p) => `${p.label} · ${p.clientName}`}
        triggerIcon={
          <Briefcase size={14} className="shrink-0 text-(--color-ink-faint)" />
        }
        triggerPlaceholder={loose ? 'Elegir venta suelta…' : 'Elegir proyecto…'}
        drawerTitle={loose ? 'Elegir venta suelta' : 'Elegir proyecto'}
        nullOptionLabel="Ninguno"
        searchPlaceholder={
          loose ? 'Buscar por cliente…' : 'Buscar por vehículo, cliente o VIN…'
        }
        emptyLabel={
          loose ? 'No hay ventas sueltas abiertas' : 'No hay proyectos abiertos'
        }
      />
    </div>
  )
}
