'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  Car,
  Gavel,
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
import { StatePill } from '@/components/ui/ui'
import { Drawer } from '@/components/ui/drawer'
import { ShareModal } from '@/features/share/components/ShareModal'
import { buildExportData } from '@/features/cotizaciones/usa/lib/export-data'
import type { QuoteWithLinks } from '@/features/cotizaciones/types'
import { buildChinaExportData } from '@/features/cotizaciones/china/lib/build-quote-china-export-data'
import { QuoteExportCard } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import { useLive } from '@/features/live/components/live-provider'
import { fmtUsd, fmtBob, relativeTime, followUpTypeLabel } from '@/lib/utils'
import { parseWallClock, shiftZone, DEFAULT_YARD_TZ } from '@/lib/dates'
import type { Vehicle } from '@/types/database'
import { VehicleImagesModal } from './VehicleImagesModal'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'

export type VehicleFollowUpPreview = {
  id: string
  vehicle_id: string
  type: string
  summary: string
  happened_at: string
}

type VehicleState = {
  id: string
  name: string
  color: string
  is_initial: boolean
  allowed_roles: string[]
}

type ResSummary = { pending: number; has_confirmed: boolean }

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

// Hora de fin de subasta: se guarda como hora de pared del yard (sin zona).
// Se formatea tal cual para "yard" y se recalcula a Bolivia sólo para mostrar.
const auctionTimeFmt = new Intl.DateTimeFormat('es-BO', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function buildExportDataForQuote(
  q: QuoteWithLinks,
  fallbackExchangeMode: 'official' | 'blue' | 'both',
) {
  const exchangeMode = q.exchange_mode ?? fallbackExchangeMode
  if (q.import_source === 'china') {
    return buildChinaExportData({
      quoteId: q.id,
      date: new Date(q.created_at).toLocaleDateString('es-BO', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      title: (q.title ?? q.vehicle?.name ?? '‎').toUpperCase(),
      asesor: q.creator?.full_name ?? q.creator?.handle ?? '—',
      snapshot: q.china_snapshot,
      exchangeMode,
      showBob: q.show_bob,
    })
  }
  return buildExportData(q, exchangeMode)
}

function newQuoteHref(v: Vehicle): string {
  const params = new URLSearchParams({
    vehicle_id: v.id,
    vehicle_name: v.name,
    vehicle_lot: v.lot,
  })
  if (v.image_url) {
    params.set('vehicle_image', v.image_url)
  }
  return `/cotizaciones/nuevo?${params.toString()}`
}

export function VehiclesListClient({
  list,
  stateMap,
  resSummary,
  quotesByVehicle,
  vFollowUpsByVehicle,
  creatorsByVehicle,
  advisor,
  exchangeMode = 'both',
}: {
  list: Vehicle[]
  stateMap: Map<string, VehicleState>
  resSummary: Map<string, ResSummary>
  quotesByVehicle: Map<string, QuoteWithLinks[]>
  vFollowUpsByVehicle: Map<string, VehicleFollowUpPreview[]>
  creatorsByVehicle: Map<string, string>
  advisor?: { name: string | null; phone: string | null } | undefined
  exchangeMode?: 'official' | 'blue' | 'both' | undefined
}) {
  const live = useLive()
  const [selected, setSelected] = useState<Vehicle | null>(null)
  const [shareState, setShareState] = useState<{
    quote: QuoteWithLinks
    defaultMode: 'cotizacion' | 'fotos' | 'social'
  } | null>(null)
  const [imagesVehicle, setImagesVehicle] = useState<Vehicle | null>(null)
  const [photoSwipe, setPhotoSwipe] = useState<{
    images: string[]
    index: number
  } | null>(null)

  function vehicleImageUrls(v: Vehicle): string[] {
    return [
      v.image_url,
      v.image_url_2,
      v.image_url_3,
      v.image_url_4,
      v.image_url_5,
    ].filter((u): u is string => typeof u === 'string' && u.trim() !== '')
  }

  const selQuotes = selected ? (quotesByVehicle.get(selected.id) ?? []) : []
  const selFollowUps = selected
    ? (vFollowUpsByVehicle.get(selected.id) ?? [])
    : []

  function openShare(
    q: QuoteWithLinks,
    defaultMode: 'cotizacion' | 'fotos' | 'social',
  ) {
    setShareState({ quote: q, defaultMode })
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((v) => {
          const st = v.current_state_id
            ? stateMap.get(v.current_state_id)
            : null
          const auctionLive =
            v.auction_end_at && new Date(v.auction_end_at) > new Date()
          const yardTz = v.yard_time_zone || DEFAULT_YARD_TZ
          const auctionWallClock = parseWallClock(v.auction_end_at)
          const res = resSummary.get(v.id)
          const latestQuote = quotesByVehicle.get(v.id)?.[0]
          const creatorName = creatorsByVehicle.get(v.id)

          return (
            <div
              key={v.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelected(v)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setSelected(v)
                }
              }}
              className="group cursor-pointer text-left"
            >
              <div className="card overflow-hidden transition-all group-hover:border-(--color-line-strong) group-hover:shadow-md">
                <div
                  className={`relative aspect-16/10 bg-(--color-surface-2)${v.image_url ? ' cursor-zoom-in' : ''}`}
                  onClick={(e) => {
                    const imgs = vehicleImageUrls(v)
                    if (imgs.length > 0) {
                      e.stopPropagation()
                      setPhotoSwipe({ images: imgs, index: 0 })
                    }
                  }}
                >
                  {v.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={v.image_url}
                      alt={v.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-(--color-ink-faint)">
                      <Car size={36} />
                    </div>
                  )}

                  {auctionLive && (
                    <span className="absolute left-2 top-2 flex items-center gap-1 rounded bg-(--color-rust) px-2 py-0.5 text-[0.65rem] font-semibold text-white">
                      <Gavel size={11} />
                      En subasta
                    </span>
                  )}

                  <span className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[0.65rem] font-medium text-white">
                    Lote {v.lot}
                  </span>
                </div>

                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold leading-tight">{v.name}</h3>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {res?.has_confirmed && (
                        <span className="badge badge-pine text-[0.65rem]">
                          reservado
                        </span>
                      )}

                      {!res?.has_confirmed && res && res.pending > 0 && (
                        <span className="badge text-[0.65rem]">
                          {res.pending} reserva{res.pending > 1 ? 's' : ''}{' '}
                          pend.
                        </span>
                      )}

                      <StatePill name={st?.name ?? null} color={st?.color} />
                    </div>
                  </div>

                  <div className="mt-1 flex items-center gap-2 text-xs text-(--color-ink-faint)">
                    <span>{v.year ?? '—'}</span>

                    {v.color && <span>· {v.color}</span>}

                    {creatorName && (
                      <span className="ml-auto flex items-center gap-1">
                        <User size={10} />
                        {creatorName}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex items-end justify-between">
                    <div className="flex flex-col gap-0.5">
                      {(() => {
                        if (!latestQuote) {
                          return null
                        }
                        const mode = latestQuote.exchange_mode ?? exchangeMode
                        const usd =
                          mode === 'official'
                            ? latestQuote.computed_total_usd
                            : latestQuote.computed_total_usd_blue
                        if (usd == null) {
                          return null
                        }
                        return (
                          <>
                            <span className="text-[0.65rem] font-medium uppercase tracking-[0.12em] text-(--color-rust)/70">
                              Última cot.
                            </span>
                            <span className="tabular text-lg font-semibold leading-none text-(--color-copper)">
                              {fmtUsd(usd)}
                            </span>
                            {mode === 'both' &&
                              latestQuote?.computed_total_bob != null && (
                                <span className="text-xs text-(--color-ink-faint) tabular-nums">
                                  {fmtBob(latestQuote.computed_total_bob)}
                                </span>
                              )}
                            {mode !== 'both' && (
                              <span className="text-[0.6rem] text-(--color-ink-faint)">
                                {mode === 'official' ? 'Oficial' : 'Paralelo'}
                              </span>
                            )}
                            <span className="flex min-w-0 items-center gap-1 text-xs text-(--color-ink-faint) mt-0.5">
                              <User size={11} className="shrink-0" />
                              <span className="truncate">
                                {latestQuote.creator?.full_name ??
                                  latestQuote.creator?.handle ??
                                  '—'}
                              </span>
                            </span>
                          </>
                        )
                      })()}
                    </div>

                    {auctionLive && auctionWallClock && (
                      <div className="flex flex-col items-end gap-1">
                        <span
                          className="flex items-center gap-1 rounded-full bg-(--color-rust)/10 px-2 py-0.5 text-[0.65rem] font-medium text-(--color-rust)"
                          title={`Hora del yard (${yardTz})`}
                        >
                          <Clock size={11} />
                          {auctionTimeFmt.format(auctionWallClock)}
                          <span className="font-normal opacity-70">(yard)</span>
                        </span>
                        <span
                          className="flex items-center gap-1 rounded-full bg-(--color-rust)/10 px-2 py-0.5 text-[0.65rem] font-medium text-(--color-rust)"
                          title="Hora de Bolivia (UTC-4)"
                        >
                          <Clock size={11} />
                          {auctionTimeFmt.format(
                            shiftZone(
                              auctionWallClock,
                              yardTz,
                              'America/La_Paz',
                            ),
                          )}
                          <span className="font-normal opacity-70">
                            (Bolivia)
                          </span>
                        </span>
                      </div>
                    )}
                  </div>

                  <div
                    className="mt-3 border-t border-(--color-line) pt-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={newQuoteHref(v)}
                        className="btn btn-primary btn-sm flex-1 justify-center gap-1 text-xs"
                      >
                        <Plus size={12} />
                        {latestQuote ? 'Nueva cotización' : 'Cotizar ahora'}
                      </Link>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm gap-1 text-xs"
                        title="Compartir"
                        onClick={() =>
                          latestQuote
                            ? openShare(latestQuote, 'social')
                            : setImagesVehicle(v)
                        }
                      >
                        <Share2 size={12} />
                      </button>
                    </div>
                    {latestQuote && (
                      <Link
                        href={`/cotizaciones?vehicle_id=${v.id}`}
                        className="mt-2 btn btn-ghost btn-sm w-full justify-center gap-1 text-xs"
                      >
                        <FileText size={12} />
                        Ver cotizaciones
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <Drawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.name ?? 'Vehículo'}
        side="right"
        size="md"
      >
        {selected && (
          <div className="space-y-6">
            {/* Vehicle creator */}
            {creatorsByVehicle.get(selected.id) && (
              <p className="flex items-center gap-1.5 text-xs text-(--color-ink-faint)">
                <User size={11} /> Registrado por{' '}
                <span className="font-medium">
                  {creatorsByVehicle.get(selected.id)}
                </span>
              </p>
            )}

            {/* Quotes */}
            <section>
              <p className="kicker mb-3">Cotizaciones recientes</p>
              {selQuotes.length === 0 ? (
                <div className="space-y-2">
                  <p className="text-sm text-(--color-ink-faint) italic">
                    Sin cotizaciones.
                  </p>
                  <Link
                    href={newQuoteHref(selected)}
                    onClick={() => setSelected(null)}
                    className="btn btn-primary btn-sm w-full justify-center gap-1"
                  >
                    <Plus size={12} /> Cotizar ahora
                  </Link>
                </div>
              ) : (
                <div className="space-y-2">
                  {selQuotes.map((q) => (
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
                            onClick={() => openShare(q, 'fotos')}
                          >
                            <Share2 size={11} /> Compartir
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  <Link
                    href={`/cotizaciones?vehicle_id=${selected.id}`}
                    onClick={() => setSelected(null)}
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
              {selFollowUps.length === 0 ? (
                <p className="text-sm text-(--color-ink-faint) italic">
                  Sin notas registradas.
                </p>
              ) : (
                <div className="space-y-2">
                  {selFollowUps.map((fu) => (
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
                onClick={() => {
                  setImagesVehicle(selected)
                  setSelected(null)
                }}
              >
                <Images size={14} /> Fotos
              </button>
              <Link
                href={`/vehiculos/${selected.id}`}
                onClick={() => setSelected(null)}
                className="btn btn-copper flex-1 justify-center gap-2"
              >
                <ExternalLink size={14} /> Ver detalles
              </Link>
            </div>
          </div>
        )}
      </Drawer>

      {shareState && (
        <ShareModal
          open
          onClose={() => setShareState(null)}
          quote={shareState.quote}
          exportData={{
            ...buildExportDataForQuote(shareState.quote, exchangeMode),
            hideCurrency: live,
          }}
          exportTemplate={QuoteExportCard}
          titleText={shareState.quote.title ?? shareState.quote.vehicle?.name}
          shareTitle={shareState.quote.vehicle?.name ?? ''}
          defaultMode={shareState.defaultMode}
          advisor={advisor}
        />
      )}

      {imagesVehicle && (
        <VehicleImagesModal
          open
          onClose={() => setImagesVehicle(null)}
          vehicle={imagesVehicle}
        />
      )}

      {photoSwipe && (
        <PhotoSwipeViewer
          images={photoSwipe.images}
          index={photoSwipe.index}
          onClose={() => setPhotoSwipe(null)}
        />
      )}
    </>
  )
}
