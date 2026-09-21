'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  Building2,
  Eye,
  FileText,
  Loader2,
  Save,
  UserRound,
} from 'lucide-react'
import { useLive } from '@/features/live/components/live-provider'
import { Modal } from '@/components/ui/modal'
import { Drawer } from '@/components/ui/drawer'
import { XCell } from '@/features/cotizaciones/components/x-cell'
import {
  QuoteConfigHeader,
  type ImportSource,
} from '@/features/cotizaciones/components/quote-config-header'
import { QuoteSectionButton } from '@/features/cotizaciones/components/quote-section-button'
import { QuoteVehiclePostButton } from '@/features/cotizaciones/components/quote-vehicle-post-button'
import { QuoteClientTab } from '@/features/cotizaciones/components/quote-client-tab'
import { QuoteTotalSummaryCard } from '@/features/cotizaciones/components/quote-total-summary-card'
import {
  InvoiceTab,
  isInvoiceComplete,
} from '@/features/cotizaciones/components/invoice-tab'
import { CatalogTab } from '@/features/cotizaciones/office/components/quote/catalog-tab'
import { OfficeVehicleModal } from '@/features/catalogo/components/office-vehicle-modal'
import { fetchOfficeVehicleCardById } from '@/features/catalogo/queries/office-vehicles.client'
import { unavailableLinkedVehicleLabel } from '@/features/cotizaciones/lib/linked-vehicle-placeholder'
import { fetchOfficeVehicleForEdit } from '@/features/catalogo/queries/office-vehicle-edit.client'
import {
  CardTemplateUnavailable,
  QuoteCard,
} from '@/features/cotizaciones/components/quote-card-template'
import { usePublishedCardTemplate } from '@/features/cotizaciones/hooks/use-resolved-card-template'
import type { CardContext } from '@/features/share/quote-card-definition'
import { useOfficeQuote } from '@/features/cotizaciones/office/hooks/use-office-quote'
import { getDeliveredQuoteForOfficeVehicle } from '@/features/cotizaciones/office/actions'
import {
  quoteExchangeLabels,
  rateForMode,
} from '@/features/configuracion/lib/quote-settings'
import type { AppSettings, OfficeVehicle } from '@/types/database'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import type { OfficePrefill } from '@/features/cotizaciones/office/types'

// API pública de la carpeta: el wizard + su prefill (lo consumen
// new-quote-switcher y la página /cotizaciones/nuevo).
export type { OfficePrefill }

/**
 * Wizard de venta en plaza (`import_source='office'`).
 *
 * Es el más simple de los tres: un vehículo del catálogo Oficina, un precio
 * acordado, un descuento opcional y los tres tipos de cambio. Sin configuración
 * avanzada, sin impuestos, sin modales de costo.
 */
export function OfficeQuote({
  settings,
  formulaVersionId,
  prefill,
  asesor = '—',
  canManageCatalog = false,
  currentUserId,
  currentUserRole,
  source,
  onSourceChange,
  exchangeMode,
  onExchangeModeChange,
  showBob,
  onShowBobChange,
  editQuoteId,
}: {
  settings: AppSettings
  /**
   * Id que se persiste; `null` = cotización anterior al versionado. No hay
   * `formula`: Oficina no tiene parámetros versionables (§9).
   */
  formulaVersionId: string | null
  prefill?: OfficePrefill | undefined
  asesor?: string
  canManageCatalog?: boolean
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  source: ImportSource
  onSourceChange: (s: ImportSource) => void
  exchangeMode: ExchangeMode
  onExchangeModeChange: (m: ExchangeMode) => void
  showBob: boolean
  onShowBobChange: (v: boolean) => void
  /** Si viene, el wizard EDITA esa cotización en vez de crear una. */
  editQuoteId?: string | undefined
}) {
  const live = useLive()
  const effExchangeMode: ExchangeMode = live ? 'blue' : exchangeMode
  const effShowBob = live ? false : showBob
  const exchangeLabels = quoteExchangeLabels(settings)

  // Plantilla publicada de Oficina, para la vista previa de una cotización
  // que todavía no existe — ver `usePublishedCardTemplate`.
  const previewCardTemplate = usePublishedCardTemplate('office')

  const {
    defaults,
    state,
    update,
    computed,
    displayBob,
    displayBobOfficial,
    selectedLead,
    setSelectedLead,
    selectedVehicle,
    linkedVehicleHidden,
    selectOfficeVehicle,
    refreshSelectedVehicle,
    saving,
    saveError,
    handleSave,
    cardContext,
    logoBase64,
  } = useOfficeQuote({
    settings,
    formulaVersionId,
    prefill,
    asesor,
    exchangeMode: effExchangeMode,
    showBob: effShowBob,
    editQuoteId,
  })

  // Nombre del campo "paralelo" bajo este modo — sólo 'unified' lo relabela
  // ("Unificado"), ver `rateForMode`.
  const blueFieldWord = rateForMode(
    effExchangeMode,
    {
      official: state.official_dollar,
      parallel: state.blue_dollar,
      customs: state.customs_dollar,
    },
    exchangeLabels,
  ).parallelFieldLabel.toLowerCase()

  const [showPreview, setShowPreview] = useState(false)
  const [clientOpen, setClientOpen] = useState(false)
  const [officeModalOpen, setOfficeModalOpen] = useState(false)
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false)

  // ── Modal CRUD del catálogo Oficina (alta/edición) ──────────────────────
  const [vehicleModal, setVehicleModal] = useState<{
    open: boolean
    vehicle: OfficeVehicle | null
  }>({ open: false, vehicle: null })
  const [editLoading, setEditLoading] = useState(false)
  // La lista del catálogo pagina server-side: `router.refresh()` ya no la
  // actualiza, así que tras crear/editar se le pide de nuevo su página.
  const [catalogRefreshToken, setCatalogRefreshToken] = useState(0)

  async function openEditSelected() {
    if (!selectedVehicle || editLoading) {
      return
    }
    setEditLoading(true)
    try {
      const full = await fetchOfficeVehicleForEdit(selectedVehicle.id)
      if (!full) {
        toast.error('No se encontró el vehículo.')
        return
      }
      setVehicleModal({ open: true, vehicle: full })
    } finally {
      setEditLoading(false)
    }
  }

  // ── Cotización entregada previa del vehículo de oficina vinculado ────────
  const officeVehicleId = state.office_vehicle_id
  const [deliveredQuote, setDeliveredQuote] = useState<QuoteDetail | null>(null)
  useEffect(() => {
    let active = true
    ;(async () => {
      const q = officeVehicleId
        ? await getDeliveredQuoteForOfficeVehicle(officeVehicleId)
        : null
      if (active) {
        setDeliveredQuote(q)
      }
    })()
    return () => {
      active = false
    }
  }, [officeVehicleId])

  return (
    <div className="space-y-4">
      <QuoteConfigHeader
        source={source}
        onSourceChange={onSourceChange}
        exchangeMode={exchangeMode}
        labels={exchangeLabels}
        onExchangeModeChange={onExchangeModeChange}
        showBob={showBob}
        onShowBobChange={onShowBobChange}
        live={live}
      />

      <div className="flex flex-wrap gap-2">
        <QuoteSectionButton
          icon={<UserRound size={14} />}
          label="Cliente"
          complete={selectedLead != null}
          valueLabel={selectedLead?.name}
          onClick={() => setClientOpen(true)}
        />
        <QuoteSectionButton
          icon={<Building2 size={14} />}
          label="Oficina"
          complete={state.office_vehicle_id != null}
          onClick={() => setOfficeModalOpen(true)}
        />
        <QuoteSectionButton
          icon={<FileText size={14} />}
          label="Invoice"
          complete={isInvoiceComplete(state)}
          valueLabel={state.kind === 'final' ? 'Final' : 'Preventa'}
          onClick={() => setInvoiceModalOpen(true)}
        />
        <QuoteSectionButton
          icon={<Eye size={14} />}
          label="Vista previa"
          onClick={() => setShowPreview(true)}
        />
      </div>

      <div className="card space-y-3 p-5">
        <QuoteVehiclePostButton
          title={state.title}
          vehicleName={
            linkedVehicleHidden
              ? unavailableLinkedVehicleLabel(canManageCatalog)
              : undefined
          }
          placeholder="Selecciona un vehículo de la oficina"
          warning={deliveredQuote != null}
          onClick={() => setOfficeModalOpen(true)}
        />

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="flex h-full flex-col">
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                <XCell
                  label={live ? 'Dólar oficial' : 'Dólar oficial (Bs)'}
                  value={state.official_dollar}
                  onChange={(v) => update({ official_dollar: v })}
                  defaultValue={defaults.official_dollar}
                  format="raw"
                  inputStep={0.01}
                  color="yellow"
                  defaultSetting={{
                    key: 'quote_official_dollar',
                    label: 'Dólar oficial',
                  }}
                  {...(effExchangeMode === 'unified'
                    ? {
                        disabledReason:
                          'No aplica en modo unificado: un solo dólar (el paralelo)',
                      }
                    : {})}
                />
                <XCell
                  label={
                    live
                      ? `Dólar ${blueFieldWord}`
                      : `Dólar ${blueFieldWord} (Bs)`
                  }
                  value={state.blue_dollar}
                  onChange={(v) => update({ blue_dollar: v })}
                  defaultValue={defaults.blue_dollar}
                  format="raw"
                  inputStep={0.01}
                  color="yellow"
                  defaultSetting={{
                    key: 'quote_blue_dollar',
                    label: `Dólar ${blueFieldWord}`,
                  }}
                />
                <XCell
                  label={
                    live
                      ? `Dólar ${exchangeLabels.customs.toLowerCase()}`
                      : `Dólar ${exchangeLabels.customs.toLowerCase()} (Bs)`
                  }
                  value={state.customs_dollar}
                  onChange={(v) => update({ customs_dollar: v })}
                  defaultValue={defaults.customs_dollar}
                  format="raw"
                  inputStep={0.01}
                  color="yellow"
                  defaultSetting={{
                    key: 'quote_customs_dollar',
                    label: `Dólar ${exchangeLabels.customs.toLowerCase()}`,
                  }}
                />
              </div>
            </div>

            <div className="mt-auto hidden pt-3 xl:block">
              <QuoteTotalSummaryCard
                totalUsd={computed.total_usd}
                totalBob={displayBob}
                totalBobOfficial={displayBobOfficial}
                showBob={effShowBob}
              />
            </div>
          </div>

          <div className="space-y-3">
            <XCell
              label="Precio acordado"
              value={state.agreed_price_usd}
              onChange={(v) => update({ agreed_price_usd: v })}
              color="green"
            />

            <div>
              <XCell
                label="Descuento"
                value={state.discount_usd}
                onChange={(v) => update({ discount_usd: v })}
                color="orange"
              />
              {/* El motor acota el descuento a [0, precio]; avisar acá evita
                  que el asesor crea que guardó una rebaja mayor que la venta. */}
              {state.discount_usd > state.agreed_price_usd && (
                <p className="mt-1 text-xs text-orange-600 dark:text-orange-400">
                  El descuento no puede superar el precio acordado: se aplica
                  como máximo {state.agreed_price_usd}.
                </p>
              )}
            </div>

            <div className="xl:hidden">
              <QuoteTotalSummaryCard
                totalUsd={computed.total_usd}
                totalBob={displayBob}
                totalBobOfficial={displayBobOfficial}
                showBob={effShowBob}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Guardar */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="btn btn-copper w-full gap-1.5 py-3"
        >
          {saving ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Save size={15} />
          )}
          {editQuoteId ? 'Guardar cambios' : 'Guardar cotización'}
        </button>
        {saveError && (
          <p className="text-sm text-(--color-rust)">{saveError}</p>
        )}
      </div>

      <Drawer
        open={clientOpen}
        onClose={() => setClientOpen(false)}
        title="Cliente"
      >
        <QuoteClientTab
          selectedLead={selectedLead}
          onSelect={setSelectedLead}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
        />
      </Drawer>

      <Drawer
        open={officeModalOpen}
        onClose={() => setOfficeModalOpen(false)}
        title="Vehículo de oficina"
        size="lg"
      >
        <CatalogTab
          title={state.title}
          onTitleChange={(t) => update({ title: t })}
          selectedVehicle={selectedVehicle}
          onSelect={selectOfficeVehicle}
          onUnlink={() => selectOfficeVehicle(null)}
          canManageCatalog={canManageCatalog}
          refreshToken={catalogRefreshToken}
          onCreate={() => setVehicleModal({ open: true, vehicle: null })}
          onEditSelected={() => void openEditSelected()}
          live={live}
        />
      </Drawer>

      <Drawer
        open={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        title="Invoice"
      >
        <InvoiceTab state={state} update={update} live={live} />
      </Drawer>

      {/* ── Modal CRUD de catálogo (admin/owner) ────────────────────────── */}
      {canManageCatalog && vehicleModal.open && (
        <OfficeVehicleModal
          key={vehicleModal.vehicle?.id ?? 'new'}
          open
          onClose={() => setVehicleModal({ open: false, vehicle: null })}
          vehicle={vehicleModal.vehicle}
          onSaved={(id) => {
            setCatalogRefreshToken((t) => t + 1)
            if (id) {
              fetchOfficeVehicleCardById(id)
                .then((v) => {
                  if (v) {
                    refreshSelectedVehicle(v)
                  }
                })
                .catch(() => {})
            }
          }}
        />
      )}

      <Modal
        open={showPreview}
        onClose={() => setShowPreview(false)}
        title="Vista previa"
        size="xl"
      >
        <div className="overflow-x-auto">
          {previewCardTemplate ? (
            <QuoteCard
              definition={previewCardTemplate}
              context={cardContext as unknown as CardContext}
              logoUrl={logoBase64}
            />
          ) : (
            <CardTemplateUnavailable />
          )}
        </div>
      </Modal>
    </div>
  )
}
