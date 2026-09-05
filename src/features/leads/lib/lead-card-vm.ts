import { differenceInCalendarDays } from 'date-fns'
import { relativeTime } from '@/lib/dates'
import type {
  FollowUpType,
  LeadSafe,
  LeadTag,
  LeadType,
} from '@/types/database'

/** Mismos textos que `LeadTypeBadge` (`@/components/ui/ui`), que sigue
 * calculando su propio color a partir de `type` — el VM no lleva color. */
const STAGE_LABELS: Record<LeadType, string> = {
  lead: 'Lead',
  prospect: 'Prospecto',
  client: 'Cliente',
}

export type LeadCardTemperature = 'hot' | 'warm' | 'cold' | 'none'

/** Único lugar donde viven los umbrales de "hace cuánto fue el último
 * contacto" — se reusan para ordenar cards, no solo para pintarlas. */
export const STALENESS_DAYS_THRESHOLDS = {
  hot: 5,
  warm: 10,
} as const

export function leadTemperature(
  daysSinceLastContact: number | null,
): LeadCardTemperature {
  if (daysSinceLastContact == null) {
    return 'none'
  }
  if (daysSinceLastContact < STALENESS_DAYS_THRESHOLDS.hot) {
    return 'hot'
  }
  if (daysSinceLastContact < STALENESS_DAYS_THRESHOLDS.warm) {
    return 'warm'
  }
  return 'cold'
}

function initialsFromName(name: string | null): string | null {
  if (!name) {
    return null
  }
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) {
    return null
  }
  const first = parts[0]!.charAt(0)
  const last = parts.length > 1 ? parts[parts.length - 1]!.charAt(0) : ''
  return `${first}${last}`.toUpperCase()
}

/** Lo que hoy `leads-list.tsx` combina a mano por lead: los tres `Map`
 * acumulados (`oppCounts`/`creatorNames`/`tagsByLead`), lo que sale de
 * `useVisitedSnapshot()`, y el contexto del viewer (`isAdmin`/`currentProfileId`)
 * que decide si se muestra el nombre de quien creó el lead. */
export interface LeadCardVmContext {
  openOpportunities: number
  lastQuoteAmountUsd: number | null
  creatorName: string | null
  tags: LeadTag[]
  isVisited: boolean
  visitedAt: number | null
  isLastVisited: boolean
  isAdmin: boolean
  currentProfileId: string
  /** Fija "hoy" para que los cálculos de días sean testeables. */
  now?: Date
}

export interface LeadCardVM {
  identity: { id: string; fullName: string; code: string | null }
  /** `null` cuando el consumidor no tiene el campo `type` del lead (ver
   * `oportunidades/lib/opp-to-lead-card-vm.ts`) — la card omite el badge. */
  stage: { key: LeadType; label: string } | null
  origin: {
    key: string | null
    label: string | null
    color: string | null
    iconName: string | null
  }
  contact: {
    phone: string | null
    phoneVisible: boolean
    city: string | null
    country: string | null
  }
  owner: { name: string | null; initials: string | null }
  lastFollowUp: {
    type: FollowUpType | null
    summary: string | null
    at: string
    daysAgo: number
    relativeLabel: string
  } | null
  staleness: {
    daysSinceLastContact: number | null
    temperature: LeadCardTemperature
  }
  /** `null` cuando el consumidor no tiene un conteo real (ver
   * `oportunidades/lib/opp-to-lead-card-vm.ts`) — la card omite la línea. */
  pipeline: {
    openOpportunities: number | null
    lastQuoteAmountUsd: number | null
  }
  tags: Array<{ id: string; label: string; color: string }>
  viewer: { seen: boolean; visitedAt: number | null; isLast: boolean }
  flags: { starred: boolean; struck: boolean }
  /** Mismo predicado que `can_write_lead()` en la base — creador o asesor con
   * acceso vigente. Gatea las escrituras inline de la card (registrar
   * seguimiento, cambiar etapa): sin bypass de rol desde
   * `20260905000000_lead_write_scope.sql`. */
  permissions: { canWrite: boolean }
}

export function toLeadCardVM(
  lead: LeadSafe,
  ctx: LeadCardVmContext,
): LeadCardVM {
  const now = ctx.now ?? new Date()

  const lastFollowUp = lead.last_follow_up_at
    ? {
        type: lead.last_follow_up_type,
        summary: lead.last_follow_up_summary,
        at: lead.last_follow_up_at,
        daysAgo: differenceInCalendarDays(
          now,
          new Date(lead.last_follow_up_at),
        ),
        relativeLabel: relativeTime(lead.last_follow_up_at),
      }
    : null

  const showOwnerName = ctx.isAdmin && lead.created_by !== ctx.currentProfileId
  // Mismo predicado que can_write_lead(): creador o asesor con acceso
  // vigente. `phone_visible` en `leads_safe` ya es ese chequeo,
  // correlacionado a auth.uid() — no hace falta una consulta aparte.
  const canWrite =
    lead.phone_visible === true || lead.created_by === ctx.currentProfileId

  return {
    identity: {
      id: lead.id,
      fullName: lead.full_name,
      code: lead.creator_seq != null ? `#${lead.creator_seq}` : null,
    },
    stage: { key: lead.type, label: STAGE_LABELS[lead.type] },
    origin: {
      key: lead.origin,
      label: lead.origin_label,
      color: lead.origin_color,
      iconName: lead.origin_icon_name,
    },
    contact: {
      phone: lead.primary_phone,
      phoneVisible: lead.phone_visible === true,
      city: lead.city,
      country: lead.country,
    },
    owner: {
      name: showOwnerName ? (ctx.creatorName ?? '?') : null,
      initials: showOwnerName ? initialsFromName(ctx.creatorName) : null,
    },
    lastFollowUp,
    staleness: {
      daysSinceLastContact: lastFollowUp?.daysAgo ?? null,
      temperature: leadTemperature(lastFollowUp?.daysAgo ?? null),
    },
    pipeline: {
      openOpportunities: ctx.openOpportunities,
      lastQuoteAmountUsd: ctx.lastQuoteAmountUsd,
    },
    tags: ctx.tags.map((t) => ({ id: t.id, label: t.name, color: t.color })),
    viewer: {
      seen: ctx.isVisited,
      visitedAt: ctx.visitedAt,
      isLast: ctx.isLastVisited,
    },
    flags: {
      starred: lead.is_favorite_by_me,
      struck: lead.is_struck_by_me,
    },
    permissions: { canWrite },
  }
}
