'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Car,
  User2,
  Loader2,
  ChevronDown,
  Share2,
  Copy,
  Flag,
  ShieldX,
  RotateCcw,
  Trash2,
  Heart,
  Eye,
} from 'lucide-react'
import Link from 'next/link'
import { Modal } from '@/components/ui/modal'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import {
  buildExportData,
  StatusSemaphore,
  type QuoteWithLinks,
} from '@/features/cotizaciones/list/components/quote-list-item'
import type { QuoteExportData } from '@/features/cotizaciones/usa/components/quote/client-quote-result-image'
import { buildChinaExportData } from '@/features/cotizaciones/china/lib/quote'
import { snapNum, snapStr } from './utils'
import { ShareModal } from '../../../../share/components/ShareModal'
import type { ActionResult } from './types'
import { QuoteDownloadButton } from '../../../../share/components/quote-download-button'
import { QuoteComments } from './quote-comments'

export function QuoteAccordionItem({
  quote,
  currentUserId,
  currentUserRole,
  onReport,
  onInvalidate,
  onReactivate,
  onDelete,
  hideShare = false,
  onRequote,
  exchangeMode,
  onToggleFavorite,
  initialIsFav,
  advisor,
}: {
  quote: QuoteWithLinks
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  onReport?:
    ((quoteId: string, reason: string | null) => ActionResult) | undefined
  onInvalidate?: ((quoteId: string) => ActionResult) | undefined
  onReactivate?: ((quoteId: string) => ActionResult) | undefined
  onDelete?: ((quoteId: string) => ActionResult) | undefined
  /** Oculta el botón "Compartir" y su modal (p. ej. previsualización en el wizard). */
  hideShare?: boolean
  onRequote?: (params: URLSearchParams) => void
  /** Fallback cuando la cotización no tiene exchange_mode propio (p. ej. cotizaciones antiguas). */
  exchangeMode?: 'official' | 'blue' | 'both' | undefined
  onToggleFavorite?: (quoteId: string) => Promise<{
    ok?: boolean
    favorited?: boolean
    count?: number
    error?: string
  }>
  initialIsFav?: boolean
  /** Usuario actual (asesor) — se usa como "Asesor" en el texto/imagen compartible, no el creador. */
  advisor?: { name: string | null; phone: string | null } | null | undefined
}) {
  const router = useRouter()
  const [expanded, setExpanded] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reportSaving, setReportSaving] = useState(false)
  const [confirming, setConfirming] = useState<
    'invalidate' | 'reactivate' | 'delete' | null
  >(null)
  const [actionSaving, setActionSaving] = useState(false)
  // Optimistic local state
  const [localStatus, setLocalStatus] = useState(quote.status)
  const [isDeleted, setIsDeleted] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [localFavCount, setLocalFavCount] = useState(quote.favorites_count ?? 0)
  const [isFav, setIsFav] = useState<boolean>(initialIsFav ?? false)
  const [favLoading, setFavLoading] = useState(false)
  const live = useLive()

  const isChina = quote.import_source === 'china'
  // La cotización manda; `exchangeMode` (prop) sólo cubre cotizaciones antiguas sin valor propio.
  const resolvedExchangeMode = quote.exchange_mode ?? exchangeMode ?? 'both'

  const titleText = quote.title ?? quote.vehicle?.name
  const shareTitle = titleText ?? 'Cotización'

  const exportData: QuoteExportData = {
    ...(isChina
      ? buildChinaExportData({
          quoteId: quote.id,
          date: new Date(quote.created_at).toLocaleDateString('es-BO', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          }),
          title: (quote.title ?? quote.vehicle?.name ?? '‎').toUpperCase(),
          asesor:
            advisor?.name ??
            quote.creator?.full_name ??
            quote.creator?.handle ??
            '—',
          snapshot: quote.china_snapshot,
          exchangeMode: resolvedExchangeMode,
          showBob: quote.show_bob,
        })
      : buildExportData(quote, resolvedExchangeMode, advisor?.name)),
    hideCurrency: live,
  }

  if (isDeleted) {
    return null
  }

  const isAdminOrOwner =
    currentUserRole === 'owner' || currentUserRole === 'admin'
  const canDelete = currentUserId === quote.created_by || isAdminOrOwner

  const ACTION_SUCCESS: Record<string, string> = {
    invalidate: 'Cotización invalidada',
    reactivate: 'Cotización reactivada',
    delete: 'Cotización eliminada',
  }

  async function handleConfirm() {
    if (!confirming) {
      return
    }
    const action = confirming
    const prevStatus = localStatus

    // Optimistic update — close modal and reflect change immediately
    if (action === 'invalidate') {
      setLocalStatus('invalid')
    } else if (action === 'reactivate') {
      setLocalStatus('active')
    } else if (action === 'delete') {
      setIsDeleted(true)
    }
    setConfirming(null)
    setActionSaving(true)

    let res: { ok?: boolean; error?: string } | undefined
    if (action === 'invalidate' && onInvalidate) {
      res = await onInvalidate(quote.id)
    } else if (action === 'reactivate' && onReactivate) {
      res = await onReactivate(quote.id)
    } else if (action === 'delete' && onDelete) {
      res = await onDelete(quote.id)
    }

    setActionSaving(false)
    if (res?.error) {
      // Revert on failure
      if (action === 'delete') {
        setIsDeleted(false)
      } else {
        setLocalStatus(prevStatus)
      }
      toast.error(res.error)
      return
    }
    toast.success(ACTION_SUCCESS[action] ?? 'Listo')
    router.refresh()
  }

  async function handleToggleFavorite() {
    if (!onToggleFavorite || favLoading) {
      return
    }
    setFavLoading(true)
    const res = await onToggleFavorite(quote.id)
    setFavLoading(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    if (res.favorited !== undefined) {
      setIsFav(res.favorited)
    }
    if (res.count !== undefined) {
      setLocalFavCount(res.count)
    }
  }

  function openConfirm(action: 'invalidate' | 'reactivate' | 'delete') {
    setConfirming(action)
    setReporting(false)
  }

  async function handleReport() {
    if (!onReport) {
      return
    }
    setReportSaving(true)
    const res = await onReport(quote.id, reportReason || null)
    setReportSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    // report_quote sólo incrementa reports_count; no cambia el status.
    toast.success('Cotización reportada')
    setReporting(false)
    setReportReason('')
    router.refresh()
  }

  const snap = quote.constants_snapshot
  const cs = quote.china_snapshot

  const prefillParams = new URLSearchParams({
    auction: String(quote.auction),
    fob_or_msrp: String(quote.fob_or_msrp),
    crane: String(quote.crane),
    transport: String(quote.transport),
    commission: String(quote.commission),
    documentation: String(quote.documentation),
    hybrid_export_cost: String(quote.hybrid_export_cost),
    blue_dollar: String(quote.blue_dollar),
    official_dollar: String(quote.official_dollar),
    fees_percent: String(quote.fees_percent),
    transfer_percent: String(quote.transfer_percent),
    special_usa_account_enabled: String(
      quote.special_usa_account_enabled === true,
    ),
    exchange_mode: resolvedExchangeMode,
    show_bob: String(quote.show_bob),
  })
  if (quote.special_usa_account != null) {
    prefillParams.set('special_usa_account', String(quote.special_usa_account))
  }
  const snapFields: Array<[string, string]> = [
    'gasoline_dp_factor',
    'flete',
    'sure_percent',
    'gto_pto',
    'gto_garage',
    'utility',
    'ga_percent',
    'iva_percent',
    'ice_percent',
    'policy_garage_invoice',
    'policy_agencia',
    'policy_gas_and_sao',
    'policy_sales_invoice',
    'policy_storage',
  ].flatMap((k) => {
    const v = snapNum(snap, k)
    return v !== undefined ? [[k, String(v)] as [string, string]] : []
  })
  for (const [k, v] of snapFields) {
    prefillParams.set(k, v)
  }
  const vt = snapStr(snap, 'vehicle_type')
  if (vt) {
    prefillParams.set('vehicle_type', vt)
  }

  const titleForPrefill = quote.title ?? quote.vehicle?.name
  if (titleForPrefill) {
    prefillParams.set('title', titleForPrefill)
  }

  if (quote.vehicle) {
    prefillParams.set('vehicle_id', quote.vehicle.id)
    prefillParams.set('vehicle_name', quote.vehicle.name)
    prefillParams.set('vehicle_lot', quote.vehicle.lot)
    if (quote.vehicle.image_url) {
      prefillParams.set('vehicle_image', quote.vehicle.image_url)
    }
  }
  if (quote.lead) {
    prefillParams.set('lead_id', quote.lead.id)
    prefillParams.set('lead_name', quote.lead.full_name)
  }

  // China usa parámetros propios derivados del snapshot.
  const chinaParams = new URLSearchParams({
    source: 'china',
    exchange_mode: resolvedExchangeMode,
    show_bob: String(quote.show_bob),
  })
  if (isChina) {
    const setNum = (param: string, key: string) => {
      const v = snapNum(cs, key)
      if (v !== undefined) {
        chinaParams.set(param, String(v))
      }
    }
    setNum('purchase_china', 'purchase_china')
    setNum('transport', 'transport')
    setNum('blue_dollar', 'tc_paralelo')
    setNum('official_dollar', 'tc_oficial')
    if (titleForPrefill) {
      chinaParams.set('title', titleForPrefill)
    }
    if (quote.catalog_vehicle_id) {
      chinaParams.set('catalog_vehicle_id', quote.catalog_vehicle_id)
    }
    if (quote.lead) {
      chinaParams.set('lead_id', quote.lead.id)
      chinaParams.set('lead_name', quote.lead.full_name)
    }
  }
  const prefillHref = `/cotizaciones/nuevo?${(isChina ? chinaParams : prefillParams).toString()}`

  return (
    <>
      {/* ── Accordion item ── */}
      <div
        className="card overflow-hidden p-0"
        style={{
          borderLeft:
            localStatus === 'active'
              ? '3px solid var(--color-pine)'
              : localStatus === 'reported'
                ? '3px solid var(--color-amber)'
                : localStatus === 'invalid'
                  ? '3px solid var(--color-rust)'
                  : undefined,
        }}
      >
        {/* Summary (toggle) */}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-(--color-surface-2)"
        >
          <StatusSemaphore
            status={localStatus}
            reportsCount={quote.reports_count}
          />

          {/* Vehicle thumbnail */}
          {quote.vehicle?.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={quote.vehicle.image_url}
              alt=""
              className="h-10 w-14 shrink-0 rounded object-cover"
            />
          ) : (
            <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded bg-(--color-surface-2)">
              <Car size={16} className="text-(--color-ink-faint)" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1">
                {titleText ? (
                  <span className="block truncate font-semibold leading-snug">
                    {titleText}
                  </span>
                ) : (
                  <span className="block text-sm text-(--color-ink-faint) italic">
                    Sin título
                  </span>
                )}
              </div>

              <span
                className={`badge shrink-0 text-[11px] ${
                  isChina ? 'badge-pine' : 'badge-copper'
                }`}
              >
                {isChina ? 'China' : 'USA'}
              </span>

              {quote.lead && (
                <div className="flex shrink-0 items-center gap-1 text-sm text-(--color-ink-soft)">
                  <User2 size={13} className="shrink-0" />
                  <span className="truncate">{quote.lead.full_name}</span>
                </div>
              )}
            </div>

            <p className="mt-0.5 text-xs text-(--color-ink-faint)">
              {relativeTime(quote.created_at)}
            </p>
          </div>

          <div className="shrink-0 text-right">
            {resolvedExchangeMode === 'official' ? (
              <>
                <p className="mb-0.5 text-[10px] leading-none uppercase tracking-wider text-(--color-ink-faint)">
                  Oficial
                </p>
                <p className="text-sm font-semibold tabular-nums">
                  {fmtUsd(quote.computed_total_usd ?? 0, live)}
                </p>
              </>
            ) : (
              <>
                {resolvedExchangeMode === 'blue' && (
                  <p className="mb-0.5 text-[10px] leading-none uppercase tracking-wider text-(--color-ink-faint)">
                    Paralelo
                  </p>
                )}
                <p className="text-sm font-semibold tabular-nums">
                  {fmtUsd(quote.computed_total_usd_blue ?? 0, live)}
                </p>
              </>
            )}

            {resolvedExchangeMode === 'both' && (
              <p className="text-xs tabular-nums text-(--color-ink-soft)">
                {fmtBob(quote.computed_total_bob ?? 0, live)}
              </p>
            )}
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            {localFavCount > 0 && (
              <span className="flex items-center gap-1 text-xs text-(--color-ink-faint)">
                <Heart
                  size={11}
                  fill={isFav ? 'currentColor' : 'none'}
                  className={isFav ? 'text-(--color-rust)' : ''}
                />
                {localFavCount}
              </span>
            )}

            {isAdminOrOwner && (quote.reports_count ?? 0) > 0 && (
              <span className="badge badge-rust text-[10px]">
                {quote.reports_count} rep.
              </span>
            )}
          </div>

          <ChevronDown
            size={18}
            className={`shrink-0 text-(--color-ink-faint) transition-transform duration-300 ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        {/* Expandable content (smooth height animation via grid-rows) */}
        <div
          className={`grid transition-[grid-template-rows] duration-300 ease-out ${
            expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          }`}
        >
          <div className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-t border-(--color-line) p-4">
              {/* Primary actions */}
              <div className="flex flex-1 flex-wrap items-center gap-2">
                {!hideShare && (
                  <button
                    type="button"
                    onClick={() => setShareOpen(true)}
                    className="btn btn-primary btn-md"
                  >
                    <Share2 size={15} />
                    Compartir
                  </button>
                )}

                {onRequote ? (
                  <button
                    type="button"
                    onClick={() =>
                      onRequote(isChina ? chinaParams : prefillParams)
                    }
                    className="btn btn-secondary btn-md"
                  >
                    <Copy size={15} />
                    Cotizar de nuevo
                  </button>
                ) : (
                  <Link href={prefillHref} className="btn btn-secondary btn-md">
                    <Copy size={15} />
                    Cotizar de nuevo
                  </Link>
                )}

                <div className="flex justify-end">
                  <Link
                    href={`/cotizaciones/${quote.id}`}
                    className="btn btn-secondary btn-md"
                  >
                    <Eye size={14} /> Ver detalle
                  </Link>
                </div>

                <QuoteDownloadButton data={exportData} />

                {onToggleFavorite && (
                  <button
                    type="button"
                    onClick={handleToggleFavorite}
                    disabled={favLoading}
                    title={
                      isFav ? 'Quitar de favoritos' : 'Agregar a favoritos'
                    }
                    className={`btn btn-icon gap-1 ${isFav ? 'text-(--color-rust)' : ''}`}
                  >
                    {favLoading ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Heart size={15} fill={isFav ? 'currentColor' : 'none'} />
                    )}
                    {localFavCount > 0 && (
                      <span className="text-xs tabular-nums">
                        {localFavCount}
                      </span>
                    )}
                  </button>
                )}
              </div>

              {/* Admin actions */}
              <div className="flex items-center gap-1 border-l border-(--color-line) pl-3">
                {onReport &&
                  localStatus !== 'invalid' &&
                  currentUserId !== quote.created_by && (
                    <button
                      type="button"
                      title="Reportar"
                      aria-label="Reportar"
                      onClick={() => {
                        setReporting(true)
                        setConfirming(null)
                      }}
                      className="btn btn-icon btn-icon-danger"
                    >
                      <Flag size={15} />
                    </button>
                  )}

                {onInvalidate &&
                  isAdminOrOwner &&
                  localStatus !== 'invalid' && (
                    <button
                      type="button"
                      title="Invalidar"
                      aria-label="Invalidar"
                      onClick={() => openConfirm('invalidate')}
                      className="btn btn-icon"
                    >
                      <ShieldX size={15} />
                    </button>
                  )}

                {onReactivate &&
                  isAdminOrOwner &&
                  localStatus === 'invalid' && (
                    <button
                      type="button"
                      title="Reactivar"
                      aria-label="Reactivar"
                      onClick={() => openConfirm('reactivate')}
                      className="btn btn-icon"
                    >
                      <RotateCcw size={15} />
                    </button>
                  )}

                {onDelete && canDelete && (
                  <button
                    type="button"
                    title="Eliminar"
                    aria-label="Eliminar"
                    onClick={() => openConfirm('delete')}
                    className="btn btn-icon btn-icon-danger"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
            {expanded && currentUserId && !live && (
              <QuoteComments
                quoteId={quote.id}
                currentUserId={currentUserId}
                currentUserRole={currentUserRole}
              />
            )}
          </div>
        </div>
      </div>

      {/* ── Share modal (tabs: Texto / Imagen) ── */}
      {!hideShare && (
        <ShareModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          quote={quote}
          exportData={exportData}
          shareTitle={shareTitle}
          titleText={titleText}
          advisor={advisor}
        />
      )}

      {/* ── Confirm modal ── */}
      <Modal
        open={!!confirming}
        onClose={() => setConfirming(null)}
        title={
          confirming === 'invalidate'
            ? 'Invalidar cotización'
            : confirming === 'reactivate'
              ? 'Reactivar cotización'
              : 'Eliminar cotización'
        }
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-(--color-ink-soft)">
            {confirming === 'invalidate' &&
              'La cotización se marcará como inválida. Esta acción indica que los datos ya no son correctos.'}
            {confirming === 'reactivate' &&
              'La cotización volverá a marcarse como activa.'}
            {confirming === 'delete' &&
              'Se eliminará permanentemente esta cotización. Esta acción no se puede deshacer.'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleConfirm}
              disabled={actionSaving}
              className="btn btn-sm"
              style={
                confirming === 'delete'
                  ? { background: 'var(--color-rust)', color: '#fff' }
                  : undefined
              }
            >
              {actionSaving ? (
                <Loader2 size={13} className="inline animate-spin" />
              ) : null}
              {actionSaving ? '…' : 'Confirmar'}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(null)}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Report modal ── */}
      <Modal
        open={reporting}
        onClose={() => {
          setReporting(false)
          setReportReason('')
        }}
        title="Reportar cotización"
        size="sm"
      >
        <div className="space-y-3">
          <p className="text-sm text-(--color-ink-soft)">
            Indica si esta cotización tiene datos incorrectos o desactualizados.
          </p>
          <input
            type="text"
            className="input text-sm"
            placeholder="Motivo (opcional)"
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            autoFocus
          />
          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="button"
              onClick={handleReport}
              disabled={reportSaving}
              className="btn btn-sm"
              style={{ background: 'var(--color-rust)', color: '#fff' }}
            >
              {reportSaving ? (
                <Loader2 size={13} className="inline animate-spin" />
              ) : null}
              Confirmar reporte
            </button>
            <button
              type="button"
              onClick={() => {
                setReporting(false)
                setReportReason('')
              }}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>
    </>
  )
}
