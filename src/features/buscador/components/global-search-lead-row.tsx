'use client'

import { User } from 'lucide-react'
import {
  DEFAULT_LEAD_ORIGIN_ICON_NAME,
  LEAD_ORIGIN_ICONS,
} from '@/features/leads/lib/lead-origin-icons'
import { leadHref } from '@/features/buscador/lib/result-href'
import {
  leadRowId,
  promotedRowId,
} from '@/features/buscador/lib/flatten-navigable-rows'
import { GlobalSearchRowShell } from '@/features/buscador/components/global-search-row-shell'
import type { GlobalSearchLead } from '@/features/buscador/types'

/**
 * `LeadOriginBadge` (`@/features/leads/components/lead-origin-badge`) no se
 * reusa acá: exige un prop `origin` que solo usa como gate de truthiness, y
 * `GlobalSearchLead` no tiene ningún campo `origin` (solo
 * `origin_label`/`origin_color`/`origin_icon_name`) — forzar un valor falso
 * ahí sería un prop con semántica incorrecta. Se arma el mismo chip acá,
 * reusando solo lo que sí es un export de lib legítimo: `getLeadOriginIcon`.
 */
export function GlobalSearchLeadRow({
  item,
  active,
  promoted = false,
  onNavigate,
}: {
  item: GlobalSearchLead
  active: boolean
  promoted?: boolean
  onNavigate: () => void
}) {
  // Lookup directo sobre un objeto module-level (no una función), mismo
  // patrón que `LeadOriginBadge`: la regla `react-hooks/static-components`
  // (React Compiler) marca como "componente creado en el render" cualquier
  // referencia a un componente obtenida vía llamada a función, aunque sea
  // pura — un lookup de propiedad sí lo reconoce como estático.
  const Icon =
    (item.origin_icon_name && LEAD_ORIGIN_ICONS[item.origin_icon_name]) ||
    LEAD_ORIGIN_ICONS[DEFAULT_LEAD_ORIGIN_ICON_NAME]!
  const hasOrigin = item.origin_label != null && item.origin_color != null

  return (
    <GlobalSearchRowShell
      rowId={
        promoted ? promotedRowId({ kind: 'lead', item }) : leadRowId(item.id)
      }
      href={leadHref(item.id)}
      active={active}
      icon={<User size={16} />}
      title={item.full_name}
      {...(promoted ? { typeLabel: 'Lead' } : {})}
      onNavigate={onNavigate}
      subtitle={
        <span className="flex items-center gap-1.5">
          {item.city && <span>{item.city}</span>}
          {item.creator_seq != null && <span>#{item.creator_seq}</span>}
          {hasOrigin && (
            <span
              className="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium"
              style={{
                borderColor: item.origin_color!,
                color: item.origin_color!,
                background: `${item.origin_color}15`,
              }}
              title={item.origin_label!}
            >
              <Icon size={10} />
            </span>
          )}
        </span>
      }
    />
  )
}
