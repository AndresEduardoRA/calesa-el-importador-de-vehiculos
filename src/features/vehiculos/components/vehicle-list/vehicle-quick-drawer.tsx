'use client'

import Link from 'next/link'
import {
  Clock,
  ExternalLink,
  FileText,
  Phone,
  MessageSquare,
  Mail,
  Users,
  MapPin,
  Share2,
  Images,
  Plus,
  User,
} from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { fmtUsd, relativeTime, followUpTypeLabel } from '@/lib/utils'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'
import type { VehicleFollowUpPreview } from '@/features/vehiculos/types'
import { newQuoteHref } from './lib/list-helpers'

const FOLLOW_UP_ICON: Record<string, React.ReactNode> = {
  call: <Phone size={13} />,
  whatsapp: <MessageSquare size={13} />,
  email: <Mail size={13} />,
  meeting: <Users size={13} />,
  visit: <MapPin size={13} />,
  note: <FileText size={13} />,
  other: <Clock size={13} />,
}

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

/** Drawer lateral con el resumen rápido del vehículo (cotizaciones + seguimiento). */
export function VehicleQuickDrawer({
  vehicle,
  quotes,
  followUps,
  creatorName,
  exchangeMode,
  onClose,
  onShareQuote,
  onOpenImages,
}: {
  vehicle: Vehicle | null
  quotes: QuoteWithLinks[]
  followUps: VehicleFollowUpPreview[]
  creatorName: string | undefined
  exchangeMode: ExchangeMode
  onClose: () => void
  onShareQuote: (q: QuoteWithLinks) => void
  onOpenImages: () => void
}) {
  return (
    <Drawer
      open={vehicle !== null}
      onClose={onClose}
      title={vehicle?.name ?? 'Vehículo'}
      side="right"
      size="md"
    >
      {vehicle && (
        <div className="space-y-6">
          {/* Vehicle creator */}
          {creatorName && (
            <p className="flex items-center gap-1.5 text-xs text-(--color-ink-faint)">
              <User size={11} /> Registrado por{' '}
              <span className="font-medium">{creatorName}</span>
            </p>
          )}

          {/* Quotes */}
          <section>
            <p className="kicker mb-3">Cotizaciones recientes</p>
            {quotes.length === 0 ? (
              <div className="space-y-2">
                <p className="text-sm text-(--color-ink-faint) italic">
                  Sin cotizaciones.
                </p>
                <Link
                  href={newQuoteHref(vehicle)}
                  onClick={onClose}
                  className="btn btn-primary btn-sm w-full justify-center gap-1"
                >
                  <Plus size={12} /> Cotizar ahora
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                {quotes.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {q.lead?.full_name && (
                          <p className="truncate text-sm font-medium">
                            {q.lead.full_name}
                          </p>
                        )}
                        {(q.creator?.full_name ?? q.creator?.handle) && (
                          <p className="flex items-center gap-1 text-xs text-(--color-ink-faint)">
                            <User size={10} />
                            {q.creator?.full_name ?? q.creator?.handle}
                          </p>
                        )}
                      </div>
                      <span
                        className={`${STATUS_CLASS[q.status] ?? 'badge'} shrink-0 text-[11px]`}
                      >
                        {STATUS_LABEL[q.status] ?? q.status}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold tabular-nums text-(--color-copper)">
                        {fmtUsd(
                          ((q.exchange_mode ?? exchangeMode) === 'official'
                            ? q.computed_total_usd
                            : q.computed_total_usd_blue) ?? 0,
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-(--color-ink-faint)">
                          {relativeTime(q.created_at)}
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm gap-1 text-xs"
                          onClick={() => onShareQuote(q)}
                        >
                          <Share2 size={11} /> Compartir
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                <Link
                  href={`/cotizaciones?vehicle_id=${vehicle.id}`}
                  onClick={onClose}
                  className="btn btn-ghost btn-sm w-full justify-center gap-1 text-xs"
                >
                  <FileText size={12} /> Ver todas las cotizaciones
                </Link>
              </div>
            )}
          </section>

          {/* Vehicle follow-ups */}
          <section>
            <p className="kicker mb-3">Seguimiento</p>
            {followUps.length === 0 ? (
              <p className="text-sm text-(--color-ink-faint) italic">
                Sin notas registradas.
              </p>
            ) : (
              <div className="space-y-2">
                {followUps.map((fu) => (
                  <div
                    key={fu.id}
                    className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
                  >
                    <div className="flex items-center gap-1.5 text-xs text-(--color-ink-soft)">
                      {FOLLOW_UP_ICON[fu.type] ?? <Clock size={13} />}
                      <span className="font-medium">
                        {followUpTypeLabel[
                          fu.type as keyof typeof followUpTypeLabel
                        ] ?? fu.type}
                      </span>
                      <span className="ml-auto text-(--color-ink-faint)">
                        {relativeTime(fu.happened_at)}
                      </span>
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

          {/* Footer */}
          <div className="flex gap-2 border-t border-(--color-line) pt-4">
            <button
              type="button"
              className="btn btn-ghost gap-2"
              onClick={onOpenImages}
            >
              <Images size={14} /> Fotos
            </button>
            <Link
              href={`/vehiculos/${vehicle.id}`}
              onClick={onClose}
              className="btn btn-copper flex-1 justify-center gap-2"
            >
              <ExternalLink size={14} /> Ver detalles
            </Link>
          </div>
        </div>
      )}
    </Drawer>
  )
}
