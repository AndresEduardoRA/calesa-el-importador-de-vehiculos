'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import type {
  ActionResult,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'

export type ConfirmAction = 'invalidate' | 'reactivate' | 'delete' | 'convert'

type ToggleFavorite = (quoteId: string) => Promise<{
  ok?: boolean
  favorited?: boolean
  count?: number
  error?: string
}>

/**
 * State machine optimista de una cotización: estado (activa/inválida/
 * eliminada), favorito, reporte y confirmaciones. La presentación vive en
 * `QuoteQuickDrawerBody` y sus modales.
 */
export function useQuoteItemActions({
  quote,
  onReport,
  onInvalidate,
  onReactivate,
  onDelete,
  onConvert,
  onToggleFavorite,
  initialIsFav,
}: {
  quote: QuoteWithLinks
  onReport?:
    ((quoteId: string, reason: string | null) => ActionResult) | undefined
  onInvalidate?: ((quoteId: string) => ActionResult) | undefined
  onReactivate?: ((quoteId: string) => ActionResult) | undefined
  onDelete?: ((quoteId: string) => ActionResult) | undefined
  onConvert?: ((quoteId: string) => ActionResult) | undefined
  onToggleFavorite?: ToggleFavorite | undefined
  initialIsFav?: boolean | undefined
}) {
  const [reporting, setReporting] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reportSaving, setReportSaving] = useState(false)
  const [confirming, setConfirming] = useState<ConfirmAction | null>(null)
  const [actionSaving, setActionSaving] = useState(false)
  // Optimistic local state
  const [localStatus, setLocalStatus] = useState(quote.status)
  const [isDeleted, setIsDeleted] = useState(false)
  const [localFavCount, setLocalFavCount] = useState(quote.favorites_count ?? 0)
  const [isFav, setIsFav] = useState<boolean>(initialIsFav ?? false)
  const [favLoading, setFavLoading] = useState(false)

  // Una mitad de la pareja dealer 20/40: la RPC actúa sobre las dos (docs/dealer-pareja.md §8) y el aviso lo dice.
  const pair = quote.dealer_pair_id != null
  const ACTION_SUCCESS: Record<string, string> = pair
    ? {
        invalidate: 'Se invalidaron las dos versiones (20 y 40 pies)',
        reactivate: 'Se reactivaron las dos versiones (20 y 40 pies)',
        delete: 'Se borraron las dos versiones (20 y 40 pies)',
        convert: 'Cotización convertida en venta',
      }
    : {
        invalidate: 'Cotización invalidada',
        reactivate: 'Cotización reactivada',
        delete: 'Cotización eliminada',
        convert: 'Cotización convertida en venta',
      }

  async function handleConfirm() {
    if (!confirming) {
      return
    }
    const action = confirming
    const prevStatus = localStatus

    // Optimistic update — close modal and reflect change immediately.
    // 'convert' NO participa a propósito: es de ida (docs/DECISIONES.md,
    // 2026-08-29 §5) y un rechazo de la RPC no debe dejar la card en un
    // estado optimista que revertir. La revalidación de la action trae
    // `kind: 'final'` real cuando la RPC sí tuvo éxito.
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
    } else if (action === 'convert' && onConvert) {
      res = await onConvert(quote.id)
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

  function openConfirm(action: ConfirmAction) {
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
  }

  return {
    reporting,
    setReporting,
    reportReason,
    setReportReason,
    reportSaving,
    confirming,
    setConfirming,
    actionSaving,
    localStatus,
    isDeleted,
    localFavCount,
    isFav,
    favLoading,
    handleConfirm,
    handleToggleFavorite,
    openConfirm,
    handleReport,
  }
}
