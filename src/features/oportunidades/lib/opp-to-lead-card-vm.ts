import { differenceInCalendarDays } from 'date-fns'
import { relativeTime } from '@/lib/dates'
import {
  leadTemperature,
  type LeadCardVM,
} from '@/features/leads/lib/lead-card-vm'
import type { OppForBoard } from '../types'

/**
 * Adapta una fila del kanban (`OppForBoard`) al VM de `LeadListCard`, para
 * poder mostrarla con `compact`. El `select` de `pipeline-board.ts` trae solo
 * un subconjunto de `leads_safe` (sin `type`, `origin*`, `city`, `country`) —
 * no se puede armar un `LeadSafe` completo ni llamar a `toLeadCardVM`, así
 * que se construye el VM a mano y esos campos quedan en `null`/`[]`; la card
 * en modo `compact` ya los omite en vez de mostrar datos inventados.
 *
 * Duplica el cálculo de `lastFollowUp` de `toLeadCardVM` en vez de exportarlo
 * desde ahí: `oportunidades` puede depender de `leads/lib`, nunca al revés
 * (ver CLAUDE.md raíz).
 */
export function oppToLeadCardVM(
  opp: OppForBoard,
  ctx: { isVisited: boolean; visitedAt: number | null; isLastVisited: boolean },
): LeadCardVM {
  const now = new Date()

  const lastFollowUp = opp.lastFollowUpAt
    ? {
        type: opp.lastFollowUpType,
        summary: opp.lastFollowUpSummary,
        at: opp.lastFollowUpAt,
        daysAgo: differenceInCalendarDays(now, new Date(opp.lastFollowUpAt)),
        relativeLabel: relativeTime(opp.lastFollowUpAt),
      }
    : null

  return {
    identity: {
      id: opp.leadId,
      fullName: opp.leadName,
      code: opp.leadSeq != null ? `#${opp.leadSeq}` : null,
    },
    stage: null,
    origin: { key: null, label: null, color: null, iconName: null },
    contact: {
      phone: opp.leadPhone,
      phoneVisible: opp.leadPhone != null,
      city: null,
      country: null,
    },
    owner: { name: null, initials: null },
    lastFollowUp,
    staleness: {
      daysSinceLastContact: lastFollowUp?.daysAgo ?? null,
      temperature: leadTemperature(lastFollowUp?.daysAgo ?? null),
    },
    pipeline: { openOpportunities: null, lastQuoteAmountUsd: null },
    tags: [],
    viewer: {
      seen: ctx.isVisited,
      visitedAt: ctx.visitedAt,
      isLast: ctx.isLastVisited,
    },
    flags: {
      starred: opp.isFavoriteByMe,
      struck: opp.isStruckByMe,
    },
    // Aproximación: `OppForBoard` no trae `leads.created_by` (ver comentario
    // de arriba, mismo motivo por el que otros campos quedan en null/[]).
    // `leadPhone` solo llega no-nulo cuando `leads_safe.phone_visible` es
    // real (ver pipeline-board.ts), así que es el mismo chequeo que
    // `can_write_lead()` salvo por la pata del creador — un creador sin fila
    // vigente en `lead_advisors` (el trigger falló) no vería el botón acá,
    // aunque el detalle completo sí lo dejaría escribir.
    permissions: { canWrite: opp.leadPhone != null },
  }
}
