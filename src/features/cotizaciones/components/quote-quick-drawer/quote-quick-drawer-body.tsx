'use client'

import { useCallback, useEffect, useState } from 'react'
import { relativeTime } from '@/lib/utils'
import {
  BadgeCheck,
  FileClock,
  History,
  Info,
  MessageSquare,
  Paperclip,
  ReceiptText,
  ShieldAlert,
} from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import { useUrlState } from '@/hooks/use-url-state'
import { useLive } from '@/features/live/components/live-provider'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
import { ShareModal } from '@/features/share/components/ShareModal'
import { resolveExportTemplate } from '@/features/cotizaciones/components/quote-export-template'
import { buildAccordionExportData } from '@/features/cotizaciones/lib/export-data'
import { buildShareDealerPair } from '@/features/cotizaciones/lib/share-dealer-pair'
import { useShareLinkedVehicle } from '@/features/cotizaciones/hooks/use-share-linked-vehicle'
import { resolveLinkedVehicle } from '@/features/cotizaciones/lib/quote-linked-vehicle'
import { appraisalForQuote } from '@/features/cotizaciones/lib/quote-appraisal'
import {
  fetchQuoteInvoices,
  type QuoteInvoiceRow,
} from '@/features/cotizaciones/queries/quote-invoices.client'
import { fetchQuoteAttachments } from '@/features/cotizaciones/queries/quote-attachments.client'
import { useResolvedCardTemplate } from '@/features/cotizaciones/hooks/use-resolved-card-template'
import {
  deleteQuote,
  invalidateQuote,
  reactivateQuote,
  reportQuote,
  toggleQuoteFavorite,
} from '@/features/cotizaciones/actions'
import { useQuoteItemActions } from '@/features/cotizaciones/list/hooks/use-quote-item-actions'
import { QuoteComments } from '@/features/cotizaciones/list/components/quote-item/quote-comments'
import { ConfirmActionModal } from '@/features/cotizaciones/list/components/quote-item/confirm-action-modal'
import { ReportQuoteModal } from '@/features/cotizaciones/list/components/quote-item/report-quote-modal'
import type { QuoteAppraisalAttachment } from '@/features/share/lib/quote-appraisal'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import type { SoldVehicleInfo } from '@/features/cotizaciones/queries/sold-vehicles'
import { QuoteChinaUnits } from '@/features/china/components/cotizacion/quote-china-units'
import { useQuoteChinaUnits } from '@/features/china/hooks/use-quote-china-units'
import { perUnitLabel } from '@/features/china/lib/quote-units'
import type { QuoteChinaAccess } from '@/features/china/types'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { ResumenTab } from './resumen-tab'
import { HistorialTab } from './historial-tab'
import { AdjuntosTab } from './adjuntos-tab'
import { CambiosTab } from './cambios-tab'
import { ComprobantesTab } from './comprobantes-tab'
import { ModeracionTab } from './moderacion-tab'
import { QuoteQuickDrawerFooter } from './quote-quick-drawer-footer'
import { QuotePairSwitch } from './quote-pair-switch'

const NO_CHINA_ACCESS: QuoteChinaAccess = { canRead: false, canWrite: false }

export interface QuoteQuickDrawerBodyProps {
  quote: QuoteDetail
  currentUserId?: string | undefined
  /** Venta que cerró este vehículo, cuando la cerró otra cotización. */
  soldElsewhere?: SoldVehicleInfo | null | undefined
  currentUserRole?: string | undefined
  /** Fallback cuando la cotización no trae `exchange_mode` propio (las antiguas). */
  exchangeMode?: ExchangeMode | undefined
  /** Fallback cuando la cotización no trae `show_bob` propio. */
  showBob?: boolean | undefined
  /** Copy vigente para renderizar, no histórico de la cotización. */
  exchangeLabels?: QuoteExchangeLabels | undefined
  /** Usuario actual (asesor) — se usa como "Asesor" al compartir, no el creador. */
  advisor?: { name: string | null; phone: string | null } | null | undefined
  initialIsFav?: boolean | undefined
  /** Oculta "Compartir" y su modal (p. ej. previsualización en el wizard). */
  hideShare?: boolean | undefined
  /** Rellena el cotizador in-place en vez de navegar a `/cotizaciones/nuevo`. */
  onRequote?: ((params: URLSearchParams) => void) | undefined
  /** La cotización se eliminó — el contenedor debe cerrar el detalle. */
  onDeleted?: (() => void) | undefined
  /**
   * Param de la URL donde guardar el tab activo (p. ej. `'qtab'`). Sin él, el
   * tab es estado local — es lo que quiere el modal del cotizador, que monta
   * este cuerpo fuera de su pantalla y no debería ensuciar la URL.
   */
  tabParam?: string | undefined
  /** Ídem para la cotización seleccionada dentro de la tab "Historial". */
  historyParam?: string | undefined
  /**
   * Qué ve y qué hace quien mira en cuanto a las unidades China de una venta (docs/flujos-por-origen.md
   * §2.7). Lo calcula la página servidora (conoce la perspectiva) y baja por props; sin él, el drawer
   * no muestra el bloque «Unidades China» ni rotula el monto «por unidad × N» — las superficies que
   * no lo pasan se ven exactamente como siempre.
   */
  chinaAccess?: QuoteChinaAccess | undefined
  /**
   * La otra versión de la pareja dealer 20/40 de esta cotización, si la superficie la tiene (la página del listado,
   * la ficha del lead o el chat se la pasan). Con ella aparece el selector «20 pies | 40 pies» arriba de las tabs.
   */
  pairSibling?: QuoteDetail | null | undefined
  /** Pasa a la otra versión de la pareja; quien monta el drawer cambia la cotización abierta. */
  onSelectPair?: ((id: string) => void) | undefined
}

/**
 * Cuerpo del detalle de cotización (tabs + footer de acciones), sin el cascarón
 * `Drawer`. Lo usa `QuoteQuickDrawer` (listado) y el modal del cotizador — que
 * lo monta tal cual, para no anidar un drawer dentro de un modal.
 *
 * El footer va `sticky` al final del contenido en vez de usar la prop `footer`
 * del `Drawer`: así las dos superficies comparten el mismo árbol y el appraisal
 * se calcula una sola vez.
 */
export function QuoteQuickDrawerBody({
  quote,
  currentUserId,
  soldElsewhere,
  currentUserRole,
  exchangeMode,
  showBob,
  exchangeLabels = FALLBACK_QUOTE_EXCHANGE_LABELS,
  advisor,
  initialIsFav,
  hideShare = false,
  onRequote,
  onDeleted,
  tabParam,
  historyParam,
  chinaAccess,
  pairSibling,
  onSelectPair,
}: QuoteQuickDrawerBodyProps) {
  const live = useLive()
  // Escribe el mismo param que gobierna `DetailTabs`, para poder saltar de
  // Adjuntos a Comprobantes. `DetailTabs` no expone `onChange`: comparte estado
  // por la clave de nuqs.
  const [, setActiveTab] = useUrlState(tabParam ?? null)
  const [shareOpen, setShareOpen] = useState(false)
  // Las fotos completas y características del vehículo China/Oficina, recién al abrir Compartir.
  const { shareQuote, pending: shareVehiclePending } = useShareLinkedVehicle(
    quote,
    shareOpen,
  )
  const [attachments, setAttachments] = useState<QuoteAppraisalAttachment[]>([])
  const [attachmentsLoaded, setAttachmentsLoaded] = useState(false)
  const [invoices, setInvoices] = useState<QuoteInvoiceRow[]>([])
  const [invoicesNonce, setInvoicesNonce] = useState(0)
  const [attachmentsNonce, setAttachmentsNonce] = useState(0)

  const {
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
  } = useQuoteItemActions({
    quote,
    initialIsFav,
    onReport: reportQuote,
    onInvalidate: invalidateQuote,
    onReactivate: reactivateQuote,
    onDelete: deleteQuote,
    onToggleFavorite: toggleQuoteFavorite,
  })

  // Las unidades China de una venta China final (docs/flujos-por-origen.md §2.7). Sólo si la
  // página pasó `chinaAccess` y fuera del modo presentación (no se edita nada ahí). El hook se
  // llama siempre (reglas de los hooks) y apagado no pide nada.
  const returnTo = useCurrentReturnTo()
  const chinaOn =
    chinaAccess != null &&
    !live &&
    quote.import_source === 'china' &&
    quote.kind === 'final'
  const chinaUnits = useQuoteChinaUnits(
    quote.id,
    chinaOn,
    chinaAccess ?? NO_CHINA_ACCESS,
  )

  // Un solo fetch de comprobantes para las DOS superficies que los usan (la tab
  // Comprobantes y la línea de Adjuntos). Si cada una pidiera lo suyo, abrir el
  // drawer haría la misma consulta dos veces y podrían desincronizarse tras
  // emitir o anular.
  useEffect(() => {
    let canceled = false
    if (quote.kind !== 'final') {
      return
    }
    fetchQuoteInvoices(quote.id)
      .then((rows) => {
        if (!canceled) {
          setInvoices(rows)
        }
      })
      .catch(() => undefined)
    return () => {
      canceled = true
    }
  }, [quote.id, quote.kind, invoicesNonce])

  useEffect(() => {
    let canceled = false
    fetchQuoteAttachments(quote.id).then((rows) => {
      if (!canceled) {
        setAttachments(rows)
        setAttachmentsLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [quote.id, attachmentsNonce])

  // El contenedor cierra el detalle cuando la cotización deja de existir.
  useEffect(() => {
    if (isDeleted && onDeleted) {
      onDeleted()
    }
  }, [isDeleted, onDeleted])

  const reloadAttachments = useCallback(() => {
    setAttachmentsLoaded(false)
    setAttachmentsNonce((n) => n + 1)
  }, [])

  // La cotización manda; las props solo cubren las que no tienen valor propio.
  const resolvedExchangeMode = quote.exchange_mode ?? exchangeMode ?? 'both'
  const resolvedShowBob = quote.show_bob ?? showBob ?? true

  const appraisalOpts = {
    exchangeMode: resolvedExchangeMode,
    showBob: resolvedShowBob,
    attachments,
  }
  const appraisal = appraisalForQuote(quote, appraisalOpts)

  // Misma señal que usa la tarjeta de tasación: `totalUsdOfficial == null`
  // significa que este origen no tiene un total al cambio oficial (China y
  // Oficina), así que solo se muestra el paralelo. Se deriva del appraisal ya
  // construido en vez de volver a mirar `import_source`, para que las dos
  // superficies no puedan discrepar.
  const hasOfficialTotal = appraisal.totalUsdOfficial != null
  const showBlue =
    resolvedExchangeMode === 'blue' ||
    resolvedExchangeMode === 'both' ||
    resolvedExchangeMode === 'unified' ||
    !hasOfficialTotal
  const showOfficial =
    hasOfficialTotal &&
    (resolvedExchangeMode === 'official' || resolvedExchangeMode === 'both')

  // El drawer se abre una sola vez (no se repite N veces por listado, a
  // diferencia de `QuoteCard`), así que resolver acá, al montar, no reproduce
  // el problema que evita el gate de `QuoteCard` (§10).
  const cardDefinition = useResolvedCardTemplate(quote)

  const exportOpts = {
    resolvedExchangeMode,
    advisorName: advisor?.name,
    live,
    cardDefinition,
    exchangeLabels,
  }
  const exportData = buildAccordionExportData(quote, exportOpts)
  // La pareja dealer 20/40 para Compartir, sólo mientras el modal está abierto: la hermana ya está cargada
  // (`pairSibling`) y la plantilla, el modo de cambio y `show_bob` son de la pareja, así que no se pide nada.
  const sharePair = shareOpen
    ? buildShareDealerPair({
        shareQuote,
        sibling: pairSibling,
        exportOf: (q) => buildAccordionExportData(q, exportOpts),
      })
    : null

  const isAdminOrOwner =
    currentUserRole === 'owner' || currentUserRole === 'admin'
  const canDelete = currentUserId === quote.created_by || isAdminOrOwner

  // Espeja lo que la BD deja hacer, para no ofrecer un botón que va a fallar:
  // una PREVENTA la edita su autor o admin/owner (policy "quotes: editar"); una
  // FINAL sólo admin/owner (trigger `trg_quotes_enforce_final`). En modo
  // presentación no se edita nada.
  // Espeja la policy "quote_revisions: leer autor y admin".
  const canSeeRevisions = isAdminOrOwner || currentUserId === quote.created_by

  const canEdit =
    !live &&
    localStatus !== 'invalid' &&
    (quote.kind === 'final' ? isAdminOrOwner : canDelete)
  const canReport = !!currentUserId && currentUserId !== quote.created_by
  const showModeration =
    (quote.reports_count ?? 0) > 0 ||
    localStatus === 'invalid' ||
    isAdminOrOwner

  const titleText = quote.title ?? quote.vehicle?.name

  const tabs: DetailTabItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      showLabel: false,
      icon: <Info size={14} />,
      content: (
        <ResumenTab
          appraisal={appraisal}
          status={localStatus}
          reportsCount={quote.reports_count}
          createdAt={quote.created_at}
          showBlue={showBlue}
          showOfficial={showOfficial}
          resolvedExchangeMode={resolvedExchangeMode}
          exchangeLabels={exchangeLabels}
          live={live}
          vehicleId={quote.vehicle?.id ?? null}
          {...(quote.import_source === 'dealer'
            ? {
                noVehicleLabel:
                  'Compra dealer USA: sin vehículo hasta que se compre',
              }
            : {})}
          linkedVehicle={resolveLinkedVehicle(quote, {
            seesTrash:
              currentUserRole === 'owner' || currentUserRole === 'admin',
          })}
          perUnitLabel={
            chinaOn ? perUnitLabel(chinaUnits.data?.declared ?? 1) : null
          }
          chinaUnits={
            chinaOn && chinaAccess ? (
              <QuoteChinaUnits
                quoteId={quote.id}
                hasLead={quote.lead != null}
                // Activa y sin unidad de Oficina: lo que la base exige para crear (§2.2).
                canCreate={localStatus === 'active' && !quote.office_vehicle_id}
                access={chinaAccess}
                state={chinaUnits}
                returnTo={returnTo}
              />
            ) : null
          }
        />
      ),
    },
    {
      key: 'historial',
      label: 'Historial del vehículo',
      showLabel: false,
      icon: <History size={14} />,
      content: (
        <HistorialTab
          vehicleId={quote.vehicle?.id ?? null}
          vehicleName={quote.vehicle?.name ?? null}
          quoteId={quote.id}
          live={live}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          advisor={advisor}
          {...(historyParam ? { urlParam: historyParam } : {})}
        />
      ),
    },
    ...(currentUserId && !live
      ? [
          {
            key: 'comentarios',
            label: 'Comentarios',
            showLabel: false,
            icon: <MessageSquare size={14} />,
            content: (
              <QuoteComments
                quoteId={quote.id}
                currentUserId={currentUserId}
                currentUserRole={currentUserRole}
              />
            ),
          },
        ]
      : []),
    {
      key: 'adjuntos',
      label: 'Adjuntos',
      showLabel: false,
      icon: <Paperclip size={14} />,
      ...(attachmentsLoaded && attachments.length > 0
        ? { count: attachments.length }
        : {}),
      content: (
        <AdjuntosTab
          quoteId={quote.id}
          attachments={attachments}
          loaded={attachmentsLoaded}
          canManage={isAdminOrOwner || currentUserId === quote.created_by}
          onChanged={reloadAttachments}
          invoiceUrl={quote.invoice_url}
          invoices={invoices}
          {...(tabParam
            ? { onOpenInvoices: () => setActiveTab('comprobantes') }
            : {})}
        />
      ),
    },
    // Sólo sobre una venta cerrada: una preventa no se factura. En modo
    // presentación se oculta, como los comentarios — muestra montos y datos del
    // cliente.
    ...(quote.kind === 'final' && !live
      ? [
          {
            key: 'comprobantes',
            label: 'Comprobantes',
            showLabel: false,
            icon: <ReceiptText size={14} />,
            content: (
              <ComprobantesTab
                quote={quote}
                invoices={invoices}
                onChanged={() => setInvoicesNonce((n) => n + 1)}
                resolvedExchangeMode={resolvedExchangeMode}
                exchangeLabels={exchangeLabels}
                canIssue={canDelete}
                canVoid={isAdminOrOwner}
              />
            ),
          },
        ]
      : []),
    // Sólo para quien puede leer `quote_revisions` (autor + admin/owner): a los
    // demás la query les vuelve vacía y verían una tab que siempre dice "sin
    // cambios", que es peor que no tenerla.
    ...(canSeeRevisions
      ? [
          {
            key: 'cambios',
            label: 'Cambios',
            showLabel: false,
            icon: <FileClock size={14} />,
            content: (
              <CambiosTab
                quoteId={quote.id}
                importSource={quote.import_source}
              />
            ),
          },
        ]
      : []),
    ...(showModeration
      ? [
          {
            key: 'moderacion',
            label: 'Moderación',
            showLabel: false,
            icon: <ShieldAlert size={14} />,
            content: (
              <ModeracionTab
                quoteId={quote.id}
                vehicleId={quote.vehicle?.id ?? null}
                status={localStatus}
                reportsCount={quote.reports_count ?? 0}
                canReport={canReport}
                canManage={isAdminOrOwner}
                canDelete={canDelete}
                onOpenReport={() => {
                  setReporting(true)
                  setConfirming(null)
                }}
                onConfirm={openConfirm}
              />
            ),
          },
        ]
      : []),
  ]

  return (
    <>
      {/*
        `min-h-full` + `flex-1` en el contenido hace que el footer quede pegado
        al fondo cuando el contenido es corto, y `sticky bottom-0` lo mantiene
        visible al hacer scroll cuando el contenido lo supera — el contenedor
        que scrollea es el propio `Drawer` (`overflow-y-auto`), no este árbol.
      */}
      <div className="flex min-h-full flex-col">
        {/* Las dos versiones de una pareja dealer: el cambio de una a otra no pierde el lugar (la pestaña vive en la URL). */}
        {pairSibling && onSelectPair && (
          <QuotePairSwitch
            current={quote}
            sibling={pairSibling}
            onSelect={onSelectPair}
          />
        )}

        {/* Aviso, no acción: la venta la cerró otra cotización y ésta se queda
            exactamente como está. Se muestra arriba de las tabs para que se vea
            sin importar en cuál esté el usuario. */}
        {soldElsewhere && (
          <a
            href={`/cotizaciones?quote=${soldElsewhere.quoteId}`}
            className="mb-3 flex items-center gap-2 rounded-lg border border-(--color-pine)/40 bg-(--color-pine-soft) px-3 py-2 text-sm text-(--color-pine) transition-opacity hover:opacity-80"
          >
            <BadgeCheck size={15} className="shrink-0" />
            <span>
              Este vehículo ya se vendió {relativeTime(soldElsewhere.soldAt)} —
              ver la cotización final
            </span>
          </a>
        )}

        <div className="flex-1">
          <DetailTabs
            key={quote.id}
            tabs={tabs}
            ariaLabel="Detalle de la cotización"
            {...(tabParam ? { urlParam: tabParam } : {})}
          />
        </div>

        <div className="sticky -bottom-4 -mx-4 -mb-4 mt-4 border-t border-(--color-line) bg-(--color-surface) px-4 py-4">
          <QuoteQuickDrawerFooter
            quote={quote}
            appraisal={appraisal}
            resolvedExchangeMode={resolvedExchangeMode}
            hideShare={hideShare}
            onShare={() => setShareOpen(true)}
            pairSibling={pairSibling ?? null}
            {...(onRequote ? { onRequote } : {})}
            canEdit={canEdit}
            canDelete={canDelete}
            onDelete={() => openConfirm('delete')}
            canReport={canReport && localStatus !== 'invalid'}
            onReport={() => {
              setReporting(true)
              setConfirming(null)
            }}
            isFav={isFav}
            favCount={localFavCount}
            favLoading={favLoading}
            onToggleFavorite={handleToggleFavorite}
          />
        </div>
      </div>

      {!hideShare && (
        <ShareModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          quote={shareQuote}
          linkedVehiclePending={shareVehiclePending}
          exportData={exportData}
          pair={sharePair ?? undefined}
          exportTemplate={resolveExportTemplate()}
          titleText={titleText}
          advisor={advisor}
        />
      )}

      <ConfirmActionModal
        confirming={confirming}
        onClose={() => setConfirming(null)}
        onConfirm={handleConfirm}
        saving={actionSaving}
        pair={quote.dealer_pair_id != null}
      />

      <ReportQuoteModal
        open={reporting}
        onClose={() => {
          setReporting(false)
          setReportReason('')
        }}
        reason={reportReason}
        onReasonChange={setReportReason}
        onConfirm={handleReport}
        saving={reportSaving}
      />
    </>
  )
}
