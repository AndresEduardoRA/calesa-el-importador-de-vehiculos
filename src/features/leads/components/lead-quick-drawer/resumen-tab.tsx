'use client'

import { useEffect, useState } from 'react'
import { Phone, PhoneOff } from 'lucide-react'
import { LeadOriginBadge } from '@/features/leads/components/lead-origin-badge'
import { LeadTypeBadge } from '@/components/ui/ui'
import { TagPill } from '@/components/ui/tag-pill'
import { fmtDateTime, relativeTime } from '@/lib/utils'
import { GENDER_LABEL } from '@/features/leads/lib/gender-label'
import { EditLeadButton } from '@/features/leads/components/edit-lead-button'
import { fetchLeadPhones } from '@/features/leads/queries/lead-phones.client'
import type { LeadSafe, LeadTag, LeadPhones } from '@/types/database'

export function ResumenTab({
  lead,
  tags,
  creatorName,
  isAdmin,
  currentProfileId,
  canWriteLead,
}: {
  lead: LeadSafe
  tags: LeadTag[]
  creatorName: string | undefined
  isAdmin: boolean
  currentProfileId: string
  /** `can_write_lead()`: gatea el botón Editar — ya no isAdmin, que no da
   * bypass de escritura. */
  canWriteLead: boolean
}) {
  // Cargado bajo demanda al abrir el tab: no viene precargado en la lista
  // (serían muchas filas innecesarias) y evita pisar los teléfonos
  // auxiliares reales con [] al editar.
  const [phones, setPhones] = useState<LeadPhones | null | undefined>(undefined)

  useEffect(() => {
    let canceled = false
    fetchLeadPhones(lead.id).then((res) => {
      if (!canceled) {
        setPhones(res)
      }
    })
    return () => {
      canceled = true
    }
  }, [lead.id])

  return (
    <div className="space-y-3 text-sm">
      <p className="mb-1 kicker">Contacto</p>

      <div className="flex items-center justify-between">
        <span className="text-(--color-ink-soft)">Nombre</span>
        <span className="text-right font-medium">{lead.full_name}</span>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-(--color-ink-soft)">Tipo</span>
        <LeadTypeBadge type={lead.type} />
      </div>

      {lead.origin && (
        <div className="flex items-center justify-between">
          <span className="text-(--color-ink-soft)">Origen</span>
          <LeadOriginBadge
            origin={lead.origin}
            label={lead.origin_label}
            color={lead.origin_color}
            iconName={lead.origin_icon_name}
          />
        </div>
      )}

      {tags.length > 0 && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-(--color-ink-soft)">Etiquetas</span>
          <div className="flex flex-wrap justify-end gap-1.5">
            {tags.map((tag) => (
              <TagPill key={tag.id} tag={tag} className="px-2 py-0.5" />
            ))}
          </div>
        </div>
      )}

      {lead.creator_seq != null && (
        <div className="flex items-center justify-between">
          <span className="text-(--color-ink-soft)">Número</span>
          <span className="font-mono">
            {isAdmin && lead.created_by !== currentProfileId
              ? `${creatorName ?? '—'} #${lead.creator_seq}`
              : `#${lead.creator_seq}`}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between">
        <span className="text-(--color-ink-soft)">ID</span>
        <span className="font-mono text-(--color-ink-faint)">
          {lead.id.slice(0, 8)}
        </span>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-(--color-ink-soft)">Creado el</span>
        <span>{fmtDateTime(lead.created_at)}</span>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-(--color-ink-soft)">Actualizado el</span>
        <span>{fmtDateTime(lead.updated_at)}</span>
      </div>

      {phones !== undefined && canWriteLead && (
        <EditLeadButton
          leadId={lead.id}
          initial={lead}
          initialPhones={phones?.aux ?? []}
          initialPrimaryPhone={phones?.primary ?? null}
          isCreator={lead.created_by === currentProfileId}
          canManageOrigins={isAdmin}
          className="btn btn-primary w-full justify-center gap-2"
        />
      )}

      <div className="border-t border-(--color-line) pt-3">
        <p className="mb-1.5 text-xs font-medium tracking-wide text-(--color-ink-soft) uppercase">
          Teléfono
        </p>
        {lead.phone_visible && lead.primary_phone ? (
          <div className="flex items-center gap-2">
            <Phone size={13} className="text-(--color-copper)" />
            <a
              href={`https://wa.me/${lead.primary_phone.replace(/\D/g, '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="tabular font-medium hover:text-(--color-copper) hover:underline"
            >
              {lead.primary_phone}
            </a>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-(--color-ink-soft)">
            <PhoneOff size={13} className="text-(--color-ink-faint)" />
            <span className="tabular">{lead.primary_phone ?? 'Oculto'}</span>
          </div>
        )}
      </div>

      {(lead.age ||
        lead.gender ||
        lead.city ||
        lead.country ||
        lead.address) && (
        <div className="space-y-2 border-t border-(--color-line) pt-3">
          {lead.age && (
            <div className="flex items-center justify-between">
              <span className="text-(--color-ink-soft)">Edad</span>
              <span>{lead.age}</span>
            </div>
          )}
          {lead.gender && (
            <div className="flex items-center justify-between">
              <span className="text-(--color-ink-soft)">Género</span>
              <span>{GENDER_LABEL[lead.gender] ?? lead.gender}</span>
            </div>
          )}
          {(lead.city || lead.country) && (
            <div className="flex items-center justify-between">
              <span className="text-(--color-ink-soft)">Ubicación</span>
              <span>
                {[lead.city, lead.country].filter(Boolean).join(', ')}
              </span>
            </div>
          )}
          {lead.address && (
            <div className="flex items-start justify-between gap-4">
              <span className="shrink-0 text-(--color-ink-soft)">
                Dirección
              </span>
              <span className="text-right">{lead.address}</span>
            </div>
          )}
        </div>
      )}

      {lead.notes && (
        <div className="border-t border-(--color-line) pt-3">
          <p className="mb-1 text-xs font-medium tracking-wide text-(--color-ink-soft) uppercase">
            Notas
          </p>
          <p className="text-(--color-ink-soft)">{lead.notes}</p>
        </div>
      )}

      <p className="text-xs text-(--color-ink-faint)">
        Último contacto:{' '}
        {lead.last_follow_up_at
          ? relativeTime(lead.last_follow_up_at)
          : 'Nunca'}
      </p>
    </div>
  )
}
