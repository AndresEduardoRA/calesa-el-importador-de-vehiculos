'use client'

import { useEffect } from 'react'
import { Phone, PhoneOff } from 'lucide-react'
import { useUrlState } from '@/hooks/use-url-state'
import { LeadOriginBadge } from '@/features/leads/components/lead-origin-badge'
import { Card, LeadTypeBadge } from '@/components/ui/ui'
import { relativeTime } from '@/lib/utils'
import { TagPill } from '@/components/ui/tag-pill'
import { LeadQuickDrawer } from '@/features/leads/components/lead-quick-drawer'
import type { LeadSafe, LeadTag } from '@/types/database'

export function LeadsListClient({
  leads,
  oppCountMap,
  creatorNames,
  isAdmin,
  currentProfileId,
  tagsByLead,
}: {
  leads: LeadSafe[]
  oppCountMap: Map<string, number>
  creatorNames: Map<string, string>
  isAdmin: boolean
  currentProfileId: string
  tagsByLead: Map<string, LeadTag[]>
}) {
  // Qué lead está abierto vive en la URL (`?lead=`): volver desde el menú o
  // recargar reabre el mismo detalle.
  const [selectedId, setSelectedId] = useUrlState('lead', { history: 'push' })
  const selected = selectedId
    ? (leads.find((l) => l.id === selectedId) ?? null)
    : null

  // El id puede quedar huérfano al cambiar de filtro o de página.
  useEffect(() => {
    if (selectedId && !selected) {
      setSelectedId(null)
    }
  }, [selectedId, selected, setSelectedId])

  return (
    <>
      <div className="grid gap-3">
        {leads.map((lead) => {
          const openOpps = oppCountMap.get(lead.id) ?? 0
          const leadTags = tagsByLead.get(lead.id) ?? []
          return (
            <button
              key={lead.id}
              type="button"
              onClick={() => setSelectedId(lead.id)}
              className="w-full text-left"
            >
              <Card className="flex flex-col gap-3 p-4 transition-colors hover:border-(--color-copper) sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold">{lead.full_name}</p>
                    <LeadTypeBadge type={lead.type} />
                    <LeadOriginBadge origin={lead.origin} compact />
                    {leadTags.map((tag) => (
                      <TagPill key={tag.id} tag={tag} className="px-2 py-0.5" />
                    ))}
                    {openOpps > 0 && (
                      <span className="badge badge-copper shrink-0">
                        {openOpps} oport.
                      </span>
                    )}
                    {lead.creator_seq != null && (
                      <span className="shrink-0 font-mono text-xs text-(--color-ink-faint)">
                        {isAdmin && lead.created_by !== currentProfileId
                          ? `${creatorNames.get(lead.created_by) ?? '?'} #${lead.creator_seq}`
                          : `#${lead.creator_seq}`}
                      </span>
                    )}
                    <span className="shrink-0 font-mono text-xs text-(--color-ink-faint)">
                      {lead.id.slice(0, 8)}
                    </span>
                  </div>
                  <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-(--color-ink-soft)">
                    {lead.phone_visible ? (
                      <>
                        <Phone size={13} className="shrink-0" />{' '}
                        {lead.primary_phone}
                      </>
                    ) : (
                      <>
                        <PhoneOff size={13} className="shrink-0" />{' '}
                        {lead.primary_phone ?? 'Oculto'}
                      </>
                    )}
                    {(lead.city || lead.country) && (
                      <span className="truncate text-(--color-ink-faint)">
                        · {[lead.city, lead.country].filter(Boolean).join(', ')}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-xs text-(--color-ink-faint)">
                      Último contacto
                    </p>
                    <p className="text-sm">
                      {lead.last_follow_up_at
                        ? relativeTime(lead.last_follow_up_at)
                        : 'Nunca'}
                    </p>
                  </div>
                </div>
              </Card>
            </button>
          )
        })}
      </div>

      <LeadQuickDrawer
        lead={selected}
        tags={selected ? (tagsByLead.get(selected.id) ?? []) : []}
        creatorName={
          selected ? creatorNames.get(selected.created_by) : undefined
        }
        isAdmin={isAdmin}
        currentProfileId={currentProfileId}
        onClose={() => setSelectedId(null)}
        tabParam="ltab"
      />
    </>
  )
}
