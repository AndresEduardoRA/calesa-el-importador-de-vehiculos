import { UserRound, Phone } from 'lucide-react'
import { Card, LeadTypeBadge } from '@/components/ui/ui'
import { LeadOriginBadge } from '@/features/leads/components/lead-origin-badge'
import { AcquireButton } from '@/features/leads/components/lead-detail'
import type { ActionResult } from '@/features/leads/types'
import type { LeadDetail } from '@/features/leads/queries/lead-detail'

export function LeadInfoCard({
  lead,
  leadPhones,
  isAdmin,
  profileId,
  profileNamesById,
  hasAccess,
  onAcquire,
}: {
  lead: LeadDetail['lead']
  leadPhones: LeadDetail['leadPhones']
  isAdmin: boolean
  profileId: string
  profileNamesById: LeadDetail['profileNamesById']
  hasAccess: boolean
  onAcquire: () => Promise<ActionResult>
}) {
  return (
    <Card className="p-5">
      <h2 className="mb-4 flex items-center gap-2 font-semibold">
        <UserRound size={16} className="text-(--color-copper)" />
        Información
      </h2>
      <div className="space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-(--color-ink-soft)">Nombre</span>
          <span className="font-medium text-right">{lead.full_name}</span>
        </div>

        <div className="flex items-center justify-between text-sm">
          <span className="text-(--color-ink-soft)">Tipo</span>
          <LeadTypeBadge type={lead.type} />
        </div>

        {lead.origin && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-(--color-ink-soft)">Origen</span>
            <LeadOriginBadge origin={lead.origin} />
          </div>
        )}

        {lead.creator_seq != null && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-(--color-ink-soft)">Número</span>
            <span className="font-mono">
              {isAdmin && lead.created_by !== profileId
                ? `${profileNamesById.get(lead.created_by) ?? '—'} #${lead.creator_seq}`
                : `#${lead.creator_seq}`}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between text-sm">
          <span className="text-(--color-ink-soft)">ID</span>
          <span className="font-mono text-(--color-ink-faint)">
            {lead.id.slice(0, 8)}
          </span>
        </div>

        <div className="border-t border-(--color-line) pt-3">
          <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft) uppercase tracking-wide">
            Teléfono
          </p>
          {leadPhones?.full_access ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm">
                <Phone size={13} className="text-(--color-copper)" />
                <a
                  href={`https://wa.me/${leadPhones.primary.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tabular font-medium hover:text-(--color-copper) hover:underline"
                >
                  {leadPhones.primary}
                </a>
              </div>
              {leadPhones.aux.map((p) => (
                <div key={p.id} className="flex items-center gap-2 text-sm">
                  <Phone size={13} className="text-(--color-copper)" />
                  <a
                    href={`https://wa.me/${p.phone.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tabular font-medium hover:text-(--color-copper) hover:underline"
                  >
                    {p.phone}
                  </a>
                  {p.label && (
                    <span className="text-xs text-(--color-ink-faint)">
                      ({p.label})
                    </span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="tabular text-sm text-(--color-ink-soft)">
              {leadPhones?.primary ?? lead.primary_phone ?? 'Oculto'}
            </p>
          )}
        </div>

        {(lead.age ||
          lead.gender ||
          lead.city ||
          lead.country ||
          lead.address) && (
          <div className="border-t border-(--color-line) pt-3 space-y-2">
            {lead.age && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-(--color-ink-soft)">Edad</span>
                <span>{lead.age}</span>
              </div>
            )}
            {lead.gender && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-(--color-ink-soft)">Género</span>
                <span>
                  {{
                    female: 'Femenino',
                    male: 'Masculino',
                    other: 'Otro',
                    unspecified: 'Prefiere no decir',
                  }[lead.gender] ?? lead.gender}
                </span>
              </div>
            )}
            {(lead.city || lead.country) && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-(--color-ink-soft)">Ubicación</span>
                <span>
                  {[lead.city, lead.country].filter(Boolean).join(', ')}
                </span>
              </div>
            )}
            {lead.address && (
              <div className="flex items-start justify-between gap-4 text-sm">
                <span className="text-(--color-ink-soft) shrink-0">
                  Dirección
                </span>
                <span className="text-right">{lead.address}</span>
              </div>
            )}
          </div>
        )}

        {lead.notes && (
          <div className="border-t border-(--color-line) pt-3">
            <p className="mb-1 text-xs font-medium text-(--color-ink-soft) uppercase tracking-wide">
              Notas
            </p>
            <p className="text-sm text-(--color-ink-soft)">{lead.notes}</p>
          </div>
        )}

        {!hasAccess && (
          <div className="rounded border border-dashed border-(--color-line-strong) bg-(--color-surface-2) p-3 text-sm text-(--color-ink-soft)">
            No tienes acceso a este lead.
            <span className="mt-2 block">
              <AcquireButton onAcquire={onAcquire} />
            </span>
          </div>
        )}
      </div>
    </Card>
  )
}
