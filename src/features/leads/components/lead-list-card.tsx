'use client'

import { Phone, PhoneOff } from 'lucide-react'
import { Card, LeadTypeBadge } from '@/components/ui/ui'
import { TagPill } from '@/components/ui/tag-pill'
import {
  VisitedBadgeSlot,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import {
  struckCardClass,
  struckTitleClass,
} from '@/components/ui/strikethrough'
import { LeadOriginBadge } from '@/features/leads/components/lead-origin-badge'
import { LeadFavoriteButton } from '@/features/leads/components/lead-favorite-button'
import { LeadStrikethroughButton } from '@/features/leads/components/lead-strikethrough-button'
import { LeadCardFollowUpPreview } from '@/features/leads/components/lead-card-follow-up-preview'
import { AddFollowUp } from '@/features/leads/components/lead-detail'
import { addFollowUp } from '@/features/leads/actions'
import type { LeadCardVM } from '@/features/leads/lib/lead-card-vm'
import type { LeadSafe } from '@/types/database'

/**
 * Card individual de `/leads`. Puramente presentacional: toda la lógica de
 * qué mostrar vive en `toLeadCardVM` (`lib/lead-card-vm.ts`); esta solo
 * decide layout/clases. Mismo markup que tenía inline `leads-list.tsx` antes
 * de la extracción — ver `docs/INVENTARIO-LEADS.md`.
 */
export function LeadListCard({
  vm,
  onOpen,
  onStrikeToggled,
  onFollowUpAdded,
}: {
  vm: LeadCardVM
  onOpen: () => void
  onStrikeToggled: (struck: boolean) => void
  onFollowUpAdded: (
    patch: Pick<
      LeadSafe,
      'last_follow_up_at' | 'last_follow_up_summary' | 'last_follow_up_type'
    >,
  ) => void
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      data-lead-id={vm.identity.id}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      className="w-full cursor-pointer text-left"
    >
      <Card
        className={`flex flex-col gap-3 p-4 transition-colors hover:border-(--color-copper) sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 ${struckCardClass(vm.flags.struck, vm.viewer.seen) || visitedCardClass(vm.viewer.seen)}`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={vm.viewer.visitedAt == null ? 'invisible' : undefined}
            >
              <VisitedDot />
            </span>
            <p
              className={`truncate font-semibold ${struckTitleClass(vm.flags.struck, vm.viewer.seen) || visitedTitleClass(vm.viewer.seen)}`}
            >
              {vm.identity.fullName}
            </p>
            <LeadTypeBadge type={vm.stage.key} />
            <LeadOriginBadge
              origin={vm.origin.key}
              label={vm.origin.label}
              color={vm.origin.color}
              iconName={vm.origin.iconName}
              compact
            />
            {vm.tags.map((tag) => (
              <TagPill
                key={tag.id}
                tag={{ name: tag.label, color: tag.color }}
                className="px-2 py-0.5"
              />
            ))}
            {/* Neutro: es un contador, no un estado. El azul de marca
                es el acento más pesado del tema y esta fila ya lleva
                tipo, origen y etiquetas de color libre. */}
            {vm.pipeline.openOpportunities > 0 && (
              <span className="badge shrink-0">
                {vm.pipeline.openOpportunities} oport.
              </span>
            )}
            {vm.identity.code != null && (
              <span className="shrink-0 font-mono text-xs text-(--color-ink-faint)">
                {vm.owner.name
                  ? `${vm.owner.name} ${vm.identity.code}`
                  : vm.identity.code}
              </span>
            )}
            <span className="shrink-0 font-mono text-xs text-(--color-ink-faint)">
              {vm.identity.id.slice(0, 8)}
            </span>
            <VisitedBadgeSlot
              at={vm.viewer.visitedAt}
              last={vm.viewer.isLast}
            />
          </div>
          <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-(--color-ink-soft)">
            {vm.contact.phoneVisible ? (
              <>
                <Phone size={13} className="shrink-0" /> {vm.contact.phone}
              </>
            ) : (
              <>
                <PhoneOff size={13} className="shrink-0" />{' '}
                {vm.contact.phone ?? 'Oculto'}
              </>
            )}
            {(vm.contact.city || vm.contact.country) && (
              <span className="truncate text-(--color-ink-faint)">
                ·{' '}
                {[vm.contact.city, vm.contact.country]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
          <div className="min-w-0 text-right">
            <p className="text-xs text-(--color-ink-faint)">
              Último seguimiento
            </p>
            <LeadCardFollowUpPreview
              at={vm.lastFollowUp?.at ?? null}
              summary={vm.lastFollowUp?.summary ?? null}
              type={vm.lastFollowUp?.type ?? null}
              className="justify-end text-sm"
            />
          </div>
          <div
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <LeadFavoriteButton
              leadId={vm.identity.id}
              initialFavorite={vm.flags.starred}
            />
            <LeadStrikethroughButton
              leadId={vm.identity.id}
              initialStruck={vm.flags.struck}
              onToggled={onStrikeToggled}
            />
            <AddFollowUp
              compact
              refresh={false}
              action={async (fd) => {
                const res = await addFollowUp(vm.identity.id, fd)
                if (!res.error && res.followUp) {
                  onFollowUpAdded({
                    last_follow_up_at: res.followUp.happened_at,
                    last_follow_up_summary: res.followUp.summary,
                    last_follow_up_type: res.followUp.type,
                  })
                }
                return res
              }}
            />
          </div>
        </div>
      </Card>
    </div>
  )
}
