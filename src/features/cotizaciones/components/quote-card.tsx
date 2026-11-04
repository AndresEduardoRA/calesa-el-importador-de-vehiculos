'use client'

import { useEffect, useRef, useState } from 'react'
import {
  BadgeCheck,
  Car,
  Copy,
  Heart,
  Layers,
  Loader2,
  MoreHorizontal,
  Pencil,
  Share2,
  Trash2,
} from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { fmtBob, fmtUsd, relativeTime } from '@/lib/utils'
import { useClickOutside } from '@/hooks/use-click-outside'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { withReturnTo } from '@/lib/return-to'
import { useLive } from '@/features/live/components/live-provider'
import { IMPORT_SOURCE_BADGE } from '@/features/cotizaciones/constants'
import { resolveExportTemplate } from '@/features/cotizaciones/components/quote-export-template'
import { buildAccordionExportData } from '@/features/cotizaciones/lib/export-data'
import { buildShareDealerPair } from '@/features/cotizaciones/lib/share-dealer-pair'
import { appraisalForQuote } from '@/features/cotizaciones/lib/quote-appraisal'
import { prefillParamsForQuote } from '@/features/cotizaciones/list/lib/prefill-params'
import { fetchQuoteAttachments } from '@/features/cotizaciones/queries/quote-attachments.client'
import { useResolvedCardTemplate } from '@/features/cotizaciones/hooks/use-resolved-card-template'
import { useShareLinkedVehicle } from '@/features/cotizaciones/hooks/use-share-linked-vehicle'
import {
  convertQuoteToSale,
  deleteQuote,
  reactivateQuote,
  toggleQuoteFavorite,
} from '@/features/cotizaciones/actions'
import { useQuoteItemActions } from '@/features/cotizaciones/list/hooks/use-quote-item-actions'
import { ConfirmActionModal } from '@/features/cotizaciones/list/components/quote-item/confirm-action-modal'
import { QuoteAppraisalButton } from '@/features/share/components/quote-appraisal-modal'
import { ShareModal } from '@/features/share/components/ShareModal'
import type { QuoteAppraisalAttachment } from '@/features/share/lib/quote-appraisal'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import type { QuoteCardVM } from '@/features/cotizaciones/lib/quote-card-vm'
import type { QuoteExchangeLabels } from '@/features/configuracion/lib/quote-settings'

/**
 * Color del carril por nivel de validación. Mismo par (fondo `-soft` + texto
 * `-ink`) que `.badge-pine/copper/rust`: los `-ink` conmutan con el tema, el
 * hue base no. `reported` usa copper (azul, "informativo") en vez de ámbar
 * por el mismo motivo que descartó ámbar en `lead-list-card.tsx`: `--color-
 * amber` no tiene `-soft` ni `-ink`, así que no hay forma accesible de pintar
 * texto ámbar en los dos temas.
 */
const RAIL_TONE: Record<QuoteCardVM['validation']['level'], string> = {
  valid: 'bg-(--color-pine-soft) text-(--color-pine-ink)',
  reported: 'bg-(--color-copper-soft) text-(--color-copper-ink)',
  invalid: 'bg-(--color-rust-soft) text-(--color-rust-ink)',
}

/** El punto es un RELLENO, no texto: usa el hue base, no el `-ink`. */
const DOT_TONE: Record<QuoteCardVM['validation']['level'], string> = {
  valid: 'bg-(--color-pine)',
  reported: 'bg-(--color-copper)',
  invalid: 'bg-(--color-rust)',
}

/** Ancho del carril cuando va al costado, y umbral del contenedor a partir del
 * cual deja de apilarse. Container query, no viewport — misma técnica que
 * `lead-list-card.tsx` para que la card sirva lista, kanban y móvil. */
const RAIL_SIDE_CLASS =
  '@[560px]:w-[248px] @[560px]:shrink-0 @[560px]:shadow-[inset_1px_0_0_var(--color-line)]'

/** Área táctil de 44px sobre un botón de 32px visuales. */
const ICON_BUTTON_CLASS =
  "relative size-8 rounded-lg border border-(--color-line) after:absolute after:-inset-1.5 after:content-['']"

function fmtSpread(spreadPercent: number): string {
  const sign = spreadPercent > 0 ? '+' : ''
  return `${sign}${spreadPercent.toFixed(1)}%`
}

/**
 * Card de una cotización en `/cotizaciones`, con la misma arquitectura de
 * "carril de decisión" que `LeadListCard`: a la izquierda identidad → estado
 * → historia, a la derecha un carril teñido por `validation.level` con el
 * monto y la acción primaria.
 *
 * Presentacional apoyada en `toQuoteCardVM` (`lib/quote-card-vm.ts`) para lo
 * que se pinta; acá se decide layout, color, y el cableado de las acciones
 * que ya existen (compartir, PDF, descartar, favorito, duplicar, editar,
 * reactivar) vía los mismos hooks/actions/modales que usa el drawer.
 */
export function QuoteCard({
  vm,
  quote,
  resolvedExchangeMode,
  showBob,
  exchangeLabels,
  advisor,
  onOpen,
  onOpenSibling,
  pairSibling,
  compact = false,
}: {
  vm: QuoteCardVM
  quote: QuoteDetail
  resolvedExchangeMode: ExchangeMode
  showBob: boolean
  exchangeLabels: QuoteExchangeLabels
  advisor: { name: string | null; phone: string | null }
  onOpen: () => void
  /** Abre la otra versión de la pareja dealer 20/40 (la línea «Pareja · 40 pies: $…»). */
  onOpenSibling?: ((id: string) => void) | undefined
  /** La otra versión de la pareja (la misma que alimenta la línea de arriba): Compartir ofrece las dos con ella. */
  pairSibling?: QuoteDetail | null | undefined
  /** El kanban de cotizaciones (a futuro) apilaría el carril y ocultaría las
   * acciones secundarias, mismo rol que `compact` en `LeadListCard`. */
  compact?: boolean
}) {
  const live = useLive()
  const returnTo = useCurrentReturnTo()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useClickOutside(menuRef, () => setMenuOpen(false), {
    enabled: menuOpen,
    escape: true,
  })

  // Los adjuntos sólo se piden cuando el usuario abre Compartir o Ver PDF, no
  // al montar la card: eager-fetch para cada fila de una lista de N
  // cotizaciones sería N requests que casi nunca se usan.
  const [attachments, setAttachments] = useState<QuoteAppraisalAttachment[]>([])
  const [attachmentsRequested, setAttachmentsRequested] = useState(false)
  useEffect(() => {
    if (!attachmentsRequested) {
      return
    }
    let canceled = false
    fetchQuoteAttachments(quote.id).then((atts) => {
      if (!canceled) {
        setAttachments(atts)
      }
    })
    return () => {
      canceled = true
    }
  }, [attachmentsRequested, quote.id])

  const [shareOpen, setShareOpen] = useState(false)
  // Mismo gate que los adjuntos (`attachmentsRequested`): resolver la
  // plantilla es una lectura por cotización, y esta card se repite N veces
  // por página de listado — recién se pide al abrir Compartir/PDF, no al
  // montar cada fila.
  const cardDefinition = useResolvedCardTemplate(
    attachmentsRequested ? quote : null,
  )
  // Y lo mismo las fotos completas y características del vehículo China/Oficina:
  // la card sólo trae la portada.
  const { shareQuote, pending: shareVehiclePending } = useShareLinkedVehicle(
    quote,
    attachmentsRequested,
  )

  const {
    confirming,
    setConfirming,
    actionSaving,
    isDeleted,
    localFavCount,
    isFav,
    favLoading,
    handleConfirm,
    handleToggleFavorite,
    openConfirm,
  } = useQuoteItemActions({
    quote,
    initialIsFav: vm.viewer.isFav,
    onDelete: deleteQuote,
    onReactivate: reactivateQuote,
    onConvert: (id) => convertQuoteToSale(id, quote.office_vehicle_id != null),
    onToggleFavorite: toggleQuoteFavorite,
  })

  if (isDeleted) {
    return null
  }

  const resolvedShowBob = quote.show_bob ?? showBob
  const appraisalOpts = {
    exchangeMode: resolvedExchangeMode,
    showBob: resolvedShowBob,
    attachments,
  }
  const appraisal = appraisalForQuote(quote, appraisalOpts)

  const exportOpts = {
    resolvedExchangeMode,
    advisorName: advisor.name,
    live,
    cardDefinition,
    exchangeLabels,
  }
  const exportData = buildAccordionExportData(quote, exportOpts)
  // La pareja dealer 20/40 para Compartir, sólo con el modal abierto (la tarjeta se repite N veces por página): la
  // hermana ya viene del listado y la plantilla es la de la pareja, así que no se pide nada.
  const sharePair = shareOpen
    ? buildShareDealerPair({
        shareQuote,
        sibling: pairSibling,
        exportOf: (q) => buildAccordionExportData(q, exportOpts),
      })
    : null

  // Una pareja dealer 20/40 se recotiza entera: la hermana trae el otro transporte y el otro export.
  const prefillParams = prefillParamsForQuote(
    quote,
    resolvedExchangeMode,
    pairSibling ?? null,
  )

  const primaryActionTitle = vm.primaryAction.disabledReason ?? undefined

  function handlePrimaryAction() {
    if (!vm.primaryAction.enabled) {
      return
    }
    if (vm.primaryAction.key === 'convert_to_sale') {
      openConfirm('convert')
      return
    }
    if (vm.primaryAction.key === 'reactivate') {
      openConfirm('reactivate')
      return
    }
    // 'review_and_authorize': no existe una mutación de "autorizar" (sólo
    // invalidar/reactivar) — abrir el detalle es lo real que hay hoy para
    // revisar los reportes (tab Moderación).
    onOpen()
  }

  const { identity, validation, price, siblings } = vm

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        // Sólo si el foco está en la card: los keydown de un modal o botón interno suben hasta acá.
        if (e.target !== e.currentTarget) {
          return
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      className="@container w-full cursor-pointer text-left"
    >
      <Card className="flex flex-col overflow-hidden p-0 transition-colors hover:border-(--color-copper) @[560px]:flex-row">
        {/* ── Izquierda: identidad → estado → historia ─────────────────── */}
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
          {/* 1 · Identidad */}
          <div className="flex min-w-0 items-start gap-3">
            {identity.vehicleImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={identity.vehicleImageUrl}
                alt=""
                className="h-12 w-16 shrink-0 rounded object-cover"
              />
            ) : (
              <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded bg-(--color-surface-2)">
                <Car size={18} className="text-(--color-ink-faint)" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              {identity.title ? (
                <p className="line-clamp-2 text-[15px] leading-snug font-semibold">
                  {identity.title}
                </p>
              ) : (
                <p className="text-sm text-(--color-ink-faint) italic">
                  Sin título
                </p>
              )}
              {identity.vehicleLine && (
                <p className="mt-0.5 truncate text-xs text-(--color-ink-soft)">
                  {identity.vehicleLine}
                </p>
              )}
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-(--color-ink-faint)">
                {[
                  identity.creatorName,
                  relativeTime(identity.createdAt),
                  identity.leadName,
                ]
                  .filter((v): v is string => v != null)
                  .map((v, i, arr) => (
                    <span key={v} className="flex items-center gap-1.5">
                      {v}
                      {i < arr.length - 1 && <span aria-hidden>·</span>}
                    </span>
                  ))}
              </p>
            </div>
          </div>

          {/* 2 · Franja de estado */}
          <div>
            <div className="flex items-center gap-1.5 text-sm font-medium">
              <span
                aria-hidden
                className={`inline-block size-2 shrink-0 rounded-full ${DOT_TONE[validation.level]}`}
              />
              <span>{validation.label}</span>
            </div>
            {validation.reason != null && (
              <p className="mt-0.5 text-xs text-(--color-ink-soft)">
                {validation.reason}
              </p>
            )}
          </div>

          {/* 3 · Chips */}
          {!compact && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={
                  identity.kind.isFinal
                    ? 'badge badge-pine text-[11px]'
                    : 'badge text-[11px]'
                }
              >
                {identity.kind.label}
              </span>
              <span
                className={`text-[11px] ${
                  IMPORT_SOURCE_BADGE[identity.importSource.key] ?? 'badge'
                }`}
              >
                {identity.importSource.label}
              </span>
              {identity.dealerContainer && (
                <span className="badge text-[11px] tabular-nums">
                  {identity.dealerContainer}
                </span>
              )}
            </div>
          )}

          {/* 4 · Historia (siblings) */}
          {(siblings.quoteCountForVehicle != null &&
            siblings.quoteCountForVehicle > 1) ||
          siblings.soldElsewhere ||
          siblings.pair ? (
            <div className="flex flex-col gap-1 text-xs text-(--color-ink-soft)">
              {siblings.quoteCountForVehicle != null &&
                siblings.quoteCountForVehicle > 1 &&
                (quote.vehicle?.id ? (
                  <a
                    href={`/cotizaciones?vehicle_id=${quote.vehicle.id}`}
                    onClick={(e) => e.stopPropagation()}
                    title="Ver todas las cotizaciones de este vehículo"
                    className="flex items-center gap-1 hover:underline"
                  >
                    <Layers size={11} />
                    {siblings.quoteCountForVehicle} cotizaciones de este
                    vehículo
                  </a>
                ) : (
                  <span className="flex items-center gap-1">
                    <Layers size={11} />
                    {siblings.quoteCountForVehicle} cotizaciones de este
                    vehículo
                  </span>
                ))}
              {siblings.pair && (
                // La otra versión de la pareja dealer (20/40 pies): un solo clic para pasar a ella.
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenSibling?.(siblings.pair?.id ?? '')
                  }}
                  title={`Abrir la versión de ${siblings.pair.containerLabel}`}
                  className="flex items-center gap-1 text-left hover:underline"
                >
                  <Layers size={11} className="shrink-0" />
                  <span className="tabular-nums">
                    Pareja · {siblings.pair.containerLabel}:{' '}
                    {fmtUsd(siblings.pair.amountUsd, live)}
                  </span>
                </button>
              )}
              {siblings.soldElsewhere && (
                <span className="flex items-center gap-1.5 rounded-md bg-(--color-pine-soft) px-2 py-1 text-(--color-pine)">
                  <BadgeCheck size={12} className="shrink-0" />
                  Este vehículo ya se vendió{' '}
                  {relativeTime(siblings.soldElsewhere.soldAt)}
                </span>
              )}
            </div>
          ) : null}
        </div>

        {/* ── Derecha: el carril de decisión ───────────────────────────── */}
        <div
          className={`flex flex-col justify-between gap-4 p-5 shadow-[inset_0_1px_0_var(--color-line)] ${RAIL_SIDE_CLASS} ${RAIL_TONE[validation.level]}`}
        >
          <div>
            {price.kind === 'no_cost' ? (
              <p className="text-lg font-semibold">
                Sin costo · revisión técnica
              </p>
            ) : (
              <>
                <p className="text-[30px] leading-none font-semibold tabular-nums">
                  {fmtUsd(price.primary.amountUsd, live)}
                </p>
                {price.primary.label && (
                  <p className="mt-1 text-xs">{price.primary.label}</p>
                )}
                {price.primary.amountBob != null && (
                  <p className="text-xs tabular-nums">
                    {fmtBob(price.primary.amountBob, live)}
                  </p>
                )}
              </>
            )}

            {price.spreadPercent != null && (
              <div className="mt-2 space-y-0.5 font-mono text-[11px]">
                <p>
                  {exchangeLabels.official} {fmtUsd(price.official)}
                </p>
                <p>
                  {exchangeLabels.blue} {fmtUsd(price.parallel)}
                </p>
                <p className="font-semibold">
                  {fmtSpread(price.spreadPercent)}
                </p>
              </div>
            )}
          </div>

          {!compact && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex flex-col gap-3"
            >
              <div className="[&>button]:min-h-11">
                <button
                  type="button"
                  onClick={handlePrimaryAction}
                  disabled={!vm.primaryAction.enabled}
                  title={primaryActionTitle}
                  className="btn btn-copper btn-md w-full disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {vm.primaryAction.label}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAttachmentsRequested(true)
                      setShareOpen(true)
                    }}
                    title="Compartir cotización"
                    className={ICON_BUTTON_CLASS}
                  >
                    <Share2 size={14} className="mx-auto" />
                  </button>

                  {/* `QuoteAppraisalButton` ya trae su propio botón/estilo
                      (`btn btn-secondary`) — el wrapper sólo dispara el fetch
                      lazy de adjuntos al hacer click, no le suma otra caja. */}
                  <span onClickCapture={() => setAttachmentsRequested(true)}>
                    <QuoteAppraisalButton data={appraisal} />
                  </span>

                  {vm.viewer.canDelete && (
                    <button
                      type="button"
                      onClick={() => openConfirm('delete')}
                      title="Eliminar cotización"
                      className={`${ICON_BUTTON_CLASS} hover:border-(--color-rust) hover:bg-(--color-rust-soft)`}
                    >
                      <Trash2 size={14} className="mx-auto" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleFavorite}
                    disabled={favLoading}
                    title={
                      isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'
                    }
                    className={`${ICON_BUTTON_CLASS} hover:border-(--color-amber) hover:bg-(--color-amber)/10 ${isFav ? 'text-(--color-rust)' : ''}`}
                  >
                    {favLoading ? (
                      <Loader2 size={14} className="mx-auto animate-spin" />
                    ) : (
                      <Heart
                        size={14}
                        className="mx-auto"
                        fill={isFav ? 'currentColor' : 'none'}
                      />
                    )}
                  </button>
                </div>

                {localFavCount > 0 && (
                  <span className="text-xs tabular-nums">{localFavCount}</span>
                )}

                <div ref={menuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setMenuOpen((v) => !v)}
                    title="Más acciones"
                    className={ICON_BUTTON_CLASS}
                  >
                    <MoreHorizontal size={14} className="mx-auto" />
                  </button>

                  {menuOpen && (
                    <div className="absolute right-0 bottom-full z-10 mb-1 w-52 rounded-lg border border-(--color-line) bg-(--color-card-bg) p-1 shadow-lg">
                      <a
                        href={withReturnTo(
                          `/cotizaciones/nuevo?${prefillParams.toString()}`,
                          returnTo,
                        )}
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-(--color-surface-2)"
                      >
                        <Copy size={13} /> Cotizar de nuevo
                      </a>
                      <a
                        href={
                          vm.viewer.canEdit
                            ? withReturnTo(
                                `/cotizaciones/${quote.id}/editar`,
                                returnTo,
                              )
                            : undefined
                        }
                        aria-disabled={!vm.viewer.canEdit}
                        title={
                          vm.viewer.canEdit
                            ? undefined
                            : 'No podés editar esta cotización'
                        }
                        onClick={(e) => {
                          e.stopPropagation()
                          if (!vm.viewer.canEdit) {
                            e.preventDefault()
                          }
                        }}
                        className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
                          vm.viewer.canEdit
                            ? 'hover:bg-(--color-surface-2)'
                            : 'cursor-not-allowed text-(--color-ink-faint)'
                        }`}
                      >
                        <Pencil size={13} /> Editar precio
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </Card>

      <div onClick={(e) => e.stopPropagation()}>
        <ShareModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          quote={shareQuote}
          linkedVehiclePending={shareVehiclePending}
          exportData={exportData}
          pair={sharePair ?? undefined}
          exportTemplate={resolveExportTemplate()}
          titleText={identity.title ?? undefined}
          advisor={advisor}
        />

        <ConfirmActionModal
          confirming={confirming}
          onClose={() => setConfirming(null)}
          onConfirm={handleConfirm}
          saving={actionSaving}
          pair={quote.dealer_pair_id != null}
        />
      </div>
    </div>
  )
}
