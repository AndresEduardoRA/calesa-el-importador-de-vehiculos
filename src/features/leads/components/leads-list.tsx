'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Phone,
  PhoneOff,
  Clock,
  ExternalLink,
  Copy,
  FileText,
} from 'lucide-react'
import { LeadOriginBadge } from '@/features/leads/components/lead-origin-badge'
import { Card, LeadTypeBadge } from '@/components/ui/ui'
import { Drawer } from '@/components/ui/drawer'
import { fmtUsd, fmtBob, relativeTime, followUpTypeLabel } from '@/lib/utils'
import { TagPill } from '@/components/ui/tag-pill'
import { FOLLOW_UP_ICON } from '@/features/leads/lib/follow-up-format'
import { GENDER_LABEL } from '@/features/leads/lib/gender-label'
import {
  AddFollowUp,
  EditFollowUpButton,
} from '@/features/leads/components/lead-detail'
import { EditLeadButton } from '@/features/leads/components/edit-lead-button'
import { addFollowUp, updateFollowUp } from '@/features/leads/actions'
import { fetchLeadPhones } from '@/features/leads/queries/lead-phones.client'
import type {
  LeadSafe,
  LeadTag,
  FollowUpType,
  LeadPhones,
} from '@/types/database'
import type {
  LeadFollowUpPreview,
  LeadQuotePreview,
} from '@/features/leads/types'

export type { LeadFollowUpPreview, LeadQuotePreview }

const STATUS_CLASS: Record<string, string> = {
  active: 'badge',
  reported: 'badge badge-rust',
  hidden: 'badge',
  invalid: 'badge badge-rust',
}
const STATUS_LABEL: Record<string, string> = {
  active: 'Activa',
  reported: 'Reportada',
  hidden: 'Oculta',
  invalid: 'Inválida',
}

export function LeadsListClient({
  leads,
  oppCountMap,
  followUpsByLead,
  quotesByLead,
  creatorNames,
  isAdmin,
  currentProfileId,
  tagsByLead,
}: {
  leads: LeadSafe[]
  oppCountMap: Map<string, number>
  followUpsByLead: Map<string, LeadFollowUpPreview[]>
  quotesByLead: Map<string, LeadQuotePreview[]>
  creatorNames: Map<string, string>
  isAdmin: boolean
  currentProfileId: string
  tagsByLead: Map<string, LeadTag[]>
}) {
  const [selected, setSelected] = useState<LeadSafe | null>(null)
  // Cargado bajo demanda al abrir el drawer, keyed por lead, para no pisar
  // initialPhones con [] y borrar los teléfonos auxiliares reales al guardar.
  const [phonesByLeadId, setPhonesByLeadId] = useState<
    Record<string, LeadPhones | null>
  >({})

  const followUps = selected ? (followUpsByLead.get(selected.id) ?? []) : []
  const quotes = selected ? (quotesByLead.get(selected.id) ?? []) : []
  const selectedTags = selected ? (tagsByLead.get(selected.id) ?? []) : []
  const selectedPhones = selected ? phonesByLeadId[selected.id] : undefined

  useEffect(() => {
    if (!selected || selected.id in phonesByLeadId) {
      return
    }
    let canceled = false
    fetchLeadPhones(selected.id).then((phones) => {
      if (!canceled) {
        setPhonesByLeadId((prev) => ({ ...prev, [selected.id]: phones }))
      }
    })
    return () => {
      canceled = true
    }
  }, [selected, phonesByLeadId])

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
              onClick={() => setSelected(lead)}
              className="w-full text-left"
            >
              <Card className="flex flex-wrap items-center justify-between gap-4 p-4 transition-colors hover:border-(--color-copper)">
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
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-(--color-ink-soft)">
                    {lead.phone_visible ? (
                      <>
                        <Phone size={13} /> {lead.primary_phone}
                      </>
                    ) : (
                      <>
                        <PhoneOff size={13} /> {lead.primary_phone ?? 'Oculto'}
                      </>
                    )}
                    {(lead.city || lead.country) && (
                      <span className="text-(--color-ink-faint)">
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

      <Drawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.full_name ?? 'Lead'}
        side="right"
        size="md"
        footer={
          selected && (
            <div className="flex gap-2">
              <Link
                href={`/cotizaciones/nuevo?${new URLSearchParams({
                  lead_id: selected.id,
                  lead_name: selected.full_name,
                }).toString()}`}
                onClick={() => setSelected(null)}
                className="btn btn-ghost flex-1 justify-center gap-2"
              >
                <FileText size={14} /> Nueva cotización
              </Link>
              <Link
                href={`/leads/${selected.id}`}
                onClick={() => setSelected(null)}
                className="btn btn-copper flex-1 justify-center gap-2"
              >
                <ExternalLink size={14} /> Ver detalles
              </Link>
            </div>
          )
        }
      >
        {selected && (
          <div className="space-y-6">
            {/* Contact */}
            <section>
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="kicker">Contacto</p>
                {selectedPhones !== undefined && (
                  <EditLeadButton
                    leadId={selected.id}
                    initial={selected}
                    initialPhones={selectedPhones?.aux ?? []}
                    initialPrimaryPhone={selectedPhones?.primary ?? null}
                    isCreator={selected.created_by === currentProfileId}
                    className="btn btn-ghost btn-sm gap-1.5"
                  />
                )}
              </div>
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-(--color-ink-soft)">Nombre</span>
                  <span className="text-right font-medium">
                    {selected.full_name}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-(--color-ink-soft)">Tipo</span>
                  <LeadTypeBadge type={selected.type} />
                </div>

                {selected.origin && (
                  <div className="flex items-center justify-between">
                    <span className="text-(--color-ink-soft)">Origen</span>
                    <LeadOriginBadge origin={selected.origin} />
                  </div>
                )}

                {selectedTags.length > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-(--color-ink-soft)">Etiquetas</span>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {selectedTags.map((tag) => (
                        <TagPill
                          key={tag.id}
                          tag={tag}
                          className="px-2 py-0.5"
                        />
                      ))}
                    </div>
                  </div>
                )}

                {selected.creator_seq != null && (
                  <div className="flex items-center justify-between">
                    <span className="text-(--color-ink-soft)">Número</span>
                    <span className="font-mono">
                      {isAdmin && selected.created_by !== currentProfileId
                        ? `${creatorNames.get(selected.created_by) ?? '—'} #${selected.creator_seq}`
                        : `#${selected.creator_seq}`}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-(--color-ink-soft)">ID</span>
                  <span className="font-mono text-(--color-ink-faint)">
                    {selected.id.slice(0, 8)}
                  </span>
                </div>

                <div className="border-t border-(--color-line) pt-3">
                  <p className="mb-1.5 text-xs font-medium tracking-wide text-(--color-ink-soft) uppercase">
                    Teléfono
                  </p>
                  {selected.phone_visible && selected.primary_phone ? (
                    <div className="flex items-center gap-2">
                      <Phone size={13} className="text-(--color-copper)" />
                      <a
                        href={`https://wa.me/${selected.primary_phone.replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tabular font-medium hover:text-(--color-copper) hover:underline"
                      >
                        {selected.primary_phone}
                      </a>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-(--color-ink-soft)">
                      <PhoneOff
                        size={13}
                        className="text-(--color-ink-faint)"
                      />
                      <span className="tabular">
                        {selected.primary_phone ?? 'Oculto'}
                      </span>
                    </div>
                  )}
                </div>

                {(selected.age ||
                  selected.gender ||
                  selected.city ||
                  selected.country ||
                  selected.address) && (
                  <div className="space-y-2 border-t border-(--color-line) pt-3">
                    {selected.age && (
                      <div className="flex items-center justify-between">
                        <span className="text-(--color-ink-soft)">Edad</span>
                        <span>{selected.age}</span>
                      </div>
                    )}
                    {selected.gender && (
                      <div className="flex items-center justify-between">
                        <span className="text-(--color-ink-soft)">Género</span>
                        <span>
                          {GENDER_LABEL[selected.gender] ?? selected.gender}
                        </span>
                      </div>
                    )}
                    {(selected.city || selected.country) && (
                      <div className="flex items-center justify-between">
                        <span className="text-(--color-ink-soft)">
                          Ubicación
                        </span>
                        <span>
                          {[selected.city, selected.country]
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                      </div>
                    )}
                    {selected.address && (
                      <div className="flex items-start justify-between gap-4">
                        <span className="shrink-0 text-(--color-ink-soft)">
                          Dirección
                        </span>
                        <span className="text-right">{selected.address}</span>
                      </div>
                    )}
                  </div>
                )}

                {selected.notes && (
                  <div className="border-t border-(--color-line) pt-3">
                    <p className="mb-1 text-xs font-medium tracking-wide text-(--color-ink-soft) uppercase">
                      Notas
                    </p>
                    <p className="text-(--color-ink-soft)">{selected.notes}</p>
                  </div>
                )}

                <p className="text-xs text-(--color-ink-faint)">
                  Último contacto:{' '}
                  {selected.last_follow_up_at
                    ? relativeTime(selected.last_follow_up_at)
                    : 'Nunca'}
                </p>
              </div>
            </section>

            {/* Follow-ups */}
            <section>
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="kicker">Últimos seguimientos</p>
                <AddFollowUp action={(fd) => addFollowUp(selected.id, fd)} />
              </div>
              {followUps.length === 0 ? (
                <p className="text-sm text-(--color-ink-faint) italic">
                  Sin seguimientos registrados.
                </p>
              ) : (
                <div className="space-y-2">
                  {followUps.map((fu) => (
                    <div
                      key={fu.id}
                      className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
                    >
                      <div className="flex items-center gap-1.5 text-xs text-(--color-ink-soft)">
                        {FOLLOW_UP_ICON[fu.type as FollowUpType] ?? (
                          <Clock size={13} />
                        )}
                        <span className="font-medium">
                          {followUpTypeLabel[
                            fu.type as keyof typeof followUpTypeLabel
                          ] ?? fu.type}
                        </span>
                        <span className="ml-auto text-(--color-ink-faint)">
                          {relativeTime(fu.happened_at)}
                        </span>
                        {(currentProfileId === fu.advisor_id || isAdmin) && (
                          <EditFollowUpButton
                            followUp={fu}
                            onUpdate={(fd) =>
                              updateFollowUp(selected.id, fu.id, fd)
                            }
                          />
                        )}
                      </div>
                      {fu.summary && (
                        <p className="mt-1.5 text-sm leading-snug">
                          {fu.summary}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Quotes */}
            <section>
              <p className="kicker mb-3">Cotizaciones recientes</p>
              {quotes.length === 0 ? (
                <p className="text-sm text-(--color-ink-faint) italic">
                  Sin cotizaciones.
                </p>
              ) : (
                <div className="space-y-2">
                  {quotes.map((q) => {
                    const prefill = new URLSearchParams({
                      lead_id: selected.id,
                      lead_name: selected.full_name,
                    })
                    if (q.vehicle) {
                      prefill.set('vehicle_id', q.vehicle.id)
                      prefill.set('vehicle_name', q.vehicle.name)
                      prefill.set('vehicle_lot', q.vehicle.lot)
                    }
                    return (
                      <div
                        key={q.id}
                        className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium leading-snug">
                              {q.title ?? q.vehicle?.name ?? 'Sin título'}
                            </p>
                            {q.vehicle?.lot && (
                              <p className="text-xs text-(--color-ink-faint)">
                                Lote {q.vehicle.lot}
                              </p>
                            )}
                          </div>
                          <span
                            className={`${STATUS_CLASS[q.status] ?? 'badge'} shrink-0 text-[11px]`}
                          >
                            {STATUS_LABEL[q.status] ?? q.status}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold tabular-nums text-(--color-copper)">
                              {fmtUsd(q.computed_total_usd)}
                            </p>
                            <p className="text-xs text-(--color-ink-faint) tabular-nums">
                              {fmtBob(q.computed_total_bob)}
                            </p>
                          </div>
                          <Link
                            href={`/cotizaciones/nuevo?${prefill.toString()}`}
                            onClick={() => setSelected(null)}
                            className="btn btn-ghost btn-sm gap-1 text-xs"
                          >
                            <Copy size={12} /> Cotizar de nuevo
                          </Link>
                        </div>
                        <p className="mt-1 text-xs text-(--color-ink-faint)">
                          {relativeTime(q.created_at)}
                        </p>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </Drawer>
    </>
  )
}
