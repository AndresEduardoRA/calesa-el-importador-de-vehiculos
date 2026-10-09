'use client'

import { useState } from 'react'
import {
  Building2,
  Eye,
  FileText,
  Loader2,
  Save,
  Settings2,
  UserRound,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import { Modal } from '@/components/ui/modal'
import { XCell } from '@/features/cotizaciones/components/x-cell'
import { TaxModal } from '@/features/cotizaciones/components/tax-modal'
import { DepreciationModal } from '@/features/cotizaciones/components/depreciation-modal'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { ChinaTransportModal } from '@/features/cotizaciones/china/components/quote/transport-modal'
import { ChinaCommissionModal } from '@/features/cotizaciones/china/components/quote/commission-modal'
import {
  CardTemplateUnavailable,
  QuoteCard,
} from '@/features/cotizaciones/components/quote-card-template'
import { usePublishedCardTemplate } from '@/features/cotizaciones/hooks/use-resolved-card-template'
import type { CardContext } from '@/features/share/quote-card-definition'
import { CatalogVehicleModal } from '@/features/cotizaciones/china/components/quote/catalog-vehicle-modal'
import { CatalogTab } from '@/features/cotizaciones/china/components/quote/catalog-tab'
import { QuoteTotalSummaryCard } from '@/features/cotizaciones/components/quote-total-summary-card'
import { AdvancedChinaConfig } from '@/features/cotizaciones/china/components/quote/advanced-china-config'
import {
  POLICY_MANUAL_DISABLED_REASON,
  PolicyCell,
  policyManualCellProps,
} from '@/features/cotizaciones/china/components/quote/policy-cell'
import { useChinaQuote } from '@/features/cotizaciones/china/hooks/use-china-quote'
import { fetchCatalogVehicleById } from '@/features/cotizaciones/china/queries/catalog-vehicles.client'
import { unavailableLinkedVehicleLabel } from '@/features/cotizaciones/lib/linked-vehicle-placeholder'
import {
  mapFactorAcrossTables,
  resolveDepreciationTable,
} from '@/features/cotizaciones/depreciation'
import type { ChinaFormulaParams } from '@/features/configuracion/lib/quote-formula'
import {
  quoteExchangeLabels,
  rateForMode,
} from '@/features/configuracion/lib/quote-settings'
import type { DepreciationScope } from '@/features/configuracion/types'
import { solvePurchaseFromPoliza } from '@/features/cotizaciones/lib/poliza'
import {
  QuoteConfigHeader,
  type ImportSource,
} from '@/features/cotizaciones/components/quote-config-header'
import { QuoteSectionButton } from '@/features/cotizaciones/components/quote-section-button'
import {
  InvoiceTab,
  isInvoiceComplete,
} from '@/features/cotizaciones/components/invoice-tab'
import { OfficeVehiclePicker } from '@/features/cotizaciones/components/office-vehicle-picker'
import { QuoteVehiclePostButton } from '@/features/cotizaciones/components/quote-vehicle-post-button'
import { QuoteClientTab } from '@/features/cotizaciones/components/quote-client-tab'
import type {
  AppSettings,
  CatalogCategory,
  CatalogVehicle,
} from '@/types/database'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { ChinaPrefill } from '@/features/cotizaciones/china/types'
import { Drawer } from '@/components/ui/drawer'

// API pública de la carpeta: el wizard + su prefill (lo consumen
// new-quote-switcher y la página /cotizaciones/nuevo).
export type { ChinaPrefill }

export function ChinaQuote({
  settings,
  formula,
  formulaVersionId,
  categories,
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
  /** Params de la versión de CHINA con la que se cotiza — nunca los de USA. */
  formula: ChinaFormulaParams
  /** Id que se persiste; `null` = cotización anterior al versionado. */
  formulaVersionId: string | null
  categories: CatalogCategory[]
  prefill?: ChinaPrefill | undefined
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
  // Igual que en USA, las tablas de depreciación son un dato global del
  // cotizador y llegan por contexto. A diferencia de USA (donde el usuario
  // elige el tipo de vehículo a mano), la señal moto/no-moto de China sale
  // del `body_style` del vehículo del catálogo vinculado — ver
  // `chinaDepreciationScope` más abajo.
  const { depreciation, canEdit } = useQuoteDefaults()
  const effExchangeMode: ExchangeMode = live ? 'blue' : exchangeMode
  const effShowBob = live ? false : showBob
  const exchangeLabels = quoteExchangeLabels(settings)

  // Plantilla publicada de China, para la vista previa de una cotización que
  // todavía no existe — ver `usePublishedCardTemplate`.
  const previewCardTemplate = usePublishedCardTemplate('china')

  const {
    defaults,
    state,
    update,
    // setKind,
    setPurchase,
    effectivePurchase,
    computed,
    taxBaseAfterGa,
    selectedLead,
    setSelectedLead,
    selectedVehicle,
    linkedVehicleHidden,
    selectCatalogVehicle,
    unlinkCatalogVehicle,
    refreshSelectedVehicle,
    gaSuggested,
    ivaSuggested,
    iceSuggested,
    transportSuggested,
    markTaxManual,
    markTransportManual,
    saving,
    saveError,
    handleSave,
    advancedModified,
    resetAdvanced,
    cardContext,
    logoBase64,
  } = useChinaQuote({
    settings,
    formula,
    formulaVersionId,
    prefill,
    asesor,
    exchangeMode: effExchangeMode,
    showBob: effShowBob,
    editQuoteId,
  })

  // Póliza fijada a mano: las celdas que sólo la alimentan quedan visibles pero
  // deshabilitadas, y el total deja de depender de la fórmula.
  const policyManual = state.policy_manual_usd !== null
  const policyCellProps = policyManualCellProps(policyManual)

  // Nombre del campo "paralelo" bajo este modo — sólo 'unified' lo relabela
  // ("Unificado"), ver `rateForMode`.
  const blueFieldWord = rateForMode(
    effExchangeMode,
    {
      official: state.official_dollar,
      parallel: state.blue_dollar,
    },
    exchangeLabels,
  ).parallelFieldLabel.toLowerCase()

  const [showPreview, setShowPreview] = useState(false)
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false)
  const [officeModalOpen, setOfficeModalOpen] = useState(false)
  const [transportHelpOpen, setTransportHelpOpen] = useState(false)
  const [commissionHelpOpen, setCommissionHelpOpen] = useState(false)
  const [taxHelpOpen, setTaxHelpOpen] = useState(false)
  const [depreciationHelpOpen, setDepreciationHelpOpen] = useState(false)
  const [vehicleModal, setVehicleModal] = useState<{
    open: boolean
    vehicle: CatalogVehicle | null
  }>({ open: false, vehicle: null })

  // ── Modales de datos (catálogo / cliente) ───────────────────────────────
  const [catalogModalOpen, setCatalogModalOpen] = useState(false)
  const [clientModalOpen, setClientModalOpen] = useState(false)
  // La lista del catálogo pagina server-side: `router.refresh()` ya no la
  // actualiza, así que tras crear/editar se le pide de nuevo su página.
  const [catalogRefreshToken, setCatalogRefreshToken] = useState(0)

  // ── Impuestos GA/IVA/ICE ──────────────────────────────────────────────────
  const taxCells = (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
      <XCell
        label="GA %"
        value={state.ga_percent}
        onChange={(v) => {
          markTaxManual('ga')
          update({ ga_percent: v })
        }}
        defaultValue={defaults.ga_percent}
        format="pct"
        inputStep={0.001}
        formulaValue={computed.poliza.computed_tax_ga}
        onFormulaChange={(v) => {
          markTaxManual('ga')
          update({
            ga_percent:
              computed.poliza.computed_cif > 0
                ? v / computed.poliza.computed_cif
                : state.ga_percent,
          })
        }}
        formulaFormat="usd"
        formulaHint="Editar monto GA en USD (recalcula el %)"
        onHelp={() => setTaxHelpOpen(true)}
        defaultSetting={{ key: 'quote_china_ga_percent', label: 'GA China' }}
        suggested={gaSuggested}
        {...policyCellProps}
      />
      <XCell
        label="IVA %"
        value={state.iva_percent}
        onChange={(v) => {
          markTaxManual('iva')
          update({ iva_percent: v })
        }}
        defaultValue={defaults.iva_percent}
        format="pct"
        inputStep={0.001}
        formulaValue={computed.poliza.computed_tax_iva}
        onFormulaChange={(v) => {
          markTaxManual('iva')
          update({
            iva_percent:
              taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.iva_percent,
          })
        }}
        formulaFormat="usd"
        formulaHint="Editar monto IVA en USD (recalcula el %)"
        onHelp={() => setTaxHelpOpen(true)}
        defaultSetting={{ key: 'quote_china_iva_percent', label: 'IVA China' }}
        suggested={ivaSuggested}
        {...policyCellProps}
      />
      <XCell
        label="ICE %"
        value={state.ice_percent}
        onChange={(v) => {
          markTaxManual('ice')
          update({ ice_percent: v })
        }}
        defaultValue={defaults.ice_percent}
        format="pct"
        color="green"
        inputStep={0.001}
        formulaValue={computed.poliza.computed_tax_ice}
        onFormulaChange={(v) => {
          markTaxManual('ice')
          update({
            ice_percent:
              taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.ice_percent,
          })
        }}
        formulaFormat="usd"
        formulaHint="Editar monto ICE en USD (recalcula el %)"
        onHelp={() => setTaxHelpOpen(true)}
        defaultSetting={{ key: 'quote_china_ice_percent', label: 'ICE China' }}
        suggested={iceSuggested}
        {...policyCellProps}
      />
    </div>
  )

  // ── Depreciación: auto vs. moto ─────────────────────────────────────────
  // Misma idea que el toggle manual de USA (`selectVehicleType`), pero acá la
  // señal no la elige el asesor: sale de `body_style` del vehículo del
  // catálogo vinculado — el mismo campo que ya sugiere tipo fiscal y tarifa
  // de transporte en `selectCatalogVehicle` (`use-china-quote.ts`).
  type SelectableVehicle = Parameters<typeof selectCatalogVehicle>[0]
  const isMoto = (v: SelectableVehicle | null) =>
    v?.body_style === 'motocicleta'

  const chinaDepreciationScope: DepreciationScope = isMoto(selectedVehicle)
    ? 'china_moto'
    : 'china'
  // Las pills necesitan datos reales para ofrecer algo: si `china_moto` está
  // vacía (recién creada, sin filas activas todavía) caen a `china` en vez de
  // no ofrecer nada. El modal de edición sigue abriendo en el scope real
  // (más abajo) aunque esté vacío — ahí es donde se carga.
  const dpTable = resolveDepreciationTable(
    depreciation,
    chinaDepreciationScope,
    'china',
  )

  function handleSelectCatalogVehicle(v: SelectableVehicle) {
    const wasMoto = isMoto(selectedVehicle)
    const willBeMoto = isMoto(v)
    selectCatalogVehicle(v)
    if (willBeMoto === wasMoto) {
      return
    }
    // Auto y moto son dos tablas distintas para el mismo año: al cambiar de
    // vehículo se traslada el factor por año, igual que el toggle de USA. Sin
    // match se conserva el valor actual — nunca se pisa por 0 lo que ya
    // había. No aplica al editar una cotización guardada, mismo criterio que
    // las sugerencias de GA/IVA/ICE/transporte de `selectCatalogVehicle`.
    if (editQuoteId == null) {
      const srcTable = wasMoto ? depreciation.china_moto : depreciation.china
      const dstTable = willBeMoto ? depreciation.china_moto : depreciation.china
      const mapped = mapFactorAcrossTables(
        srcTable,
        dstTable,
        state.gasoline_dp_factor,
      )
      update({ gasoline_dp_factor: mapped ?? state.gasoline_dp_factor })
    }
  }

  // ── Factor DP gasolina — la tabla de ayuda se muestra debajo de la XCell,
  // en pills chicas. ─────────────────────────────────────────────────────────
  const dpSection = (
    <div className="space-y-2">
      <XCell
        label="FACTOR DP GASOLINA"
        value={state.gasoline_dp_factor}
        onChange={(v) => update({ gasoline_dp_factor: v })}
        defaultValue={defaults.gasoline_dp_factor}
        format="raw"
        inputStep={0.01}
        defaultSetting={{
          key: 'quote_gasoline_dp_factor',
          label: 'Factor DP gasolina',
        }}
        {...policyCellProps}
      />
      {(canEdit || dpTable.length > 0) && (
        <div className="flex flex-wrap items-center gap-1">
          {canEdit && (
            <button
              type="button"
              onClick={() => setDepreciationHelpOpen(true)}
              title="Editar factores de depreciación"
              className="flex items-center rounded-full border border-dashed border-(--color-line) px-2 py-0.5 text-(--color-ink-faint) transition-colors hover:border-(--color-copper) hover:text-(--color-copper)"
            >
              <Settings2 size={11} />
            </button>
          )}
          {dpTable.map(({ year, factor }) => (
            <button
              key={year}
              type="button"
              onClick={() => update({ gasoline_dp_factor: factor })}
              disabled={policyManual}
              className={cn(
                'rounded-full border px-2 py-0.5 text-[11px] transition-colors',
                policyManual && 'cursor-not-allowed opacity-45',
                state.gasoline_dp_factor === factor
                  ? 'border-(--color-copper) bg-(--color-copper)/10 text-(--color-copper)'
                  : 'border-(--color-line) text-(--color-ink-faint)',
                !policyManual && 'hover:border-(--color-copper)/50',
              )}
              title={
                policyManual
                  ? POLICY_MANUAL_DISABLED_REASON
                  : `Factor ${factor}`
              }
            >
              {year}
            </button>
          ))}
        </div>
      )}
    </div>
  )

  // ── Accesos a datos: cliente, vista previa (fila secundaria) ─────────────
  const quickAccessRow = (
    <div className="flex flex-wrap gap-2">
      <QuoteSectionButton
        icon={<UserRound size={14} />}
        label="Cliente"
        complete={selectedLead != null}
        valueLabel={selectedLead?.name}
        onClick={() => setClientModalOpen(true)}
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
  )

  // ── ZONA CENTRAL (única): configuración + accesos + formulario + guardar ──
  const centerZone = (
    <>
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

      {quickAccessRow}

      <div className="card space-y-3 p-5">
        {/* Botón-publicación de vehículo (donde antes iba el título): abre el
          modal con el catálogo (selección/creación). */}
        <QuoteVehiclePostButton
          title={state.title}
          vehicleName={
            selectedVehicle?.description ??
            (linkedVehicleHidden
              ? unavailableLinkedVehicleLabel(canManageCatalog)
              : undefined)
          }
          placeholder="Selecciona del catálogo"
          onClick={() => setCatalogModalOpen(true)}
        />

        <div className="grid gap-5 grid-cols-1 xl:grid-cols-2">
          <div className="flex h-full flex-col">
            <div className="space-y-3">
              {/* Tipos de cambio */}
              <div className={`grid grid-cols-1 lg:grid-cols-2 gap-3`}>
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
              </div>

              {/* MSRP */}
              <XCell
                label={live ? 'PRECIO BASE' : 'VALOR TABLA MSRP'}
                value={state.fob_or_msrp}
                onChange={(v) =>
                  update({
                    fob_or_msrp: v,
                    negotiated_price: v,
                    negotiated_linked: true,
                  })
                }
                color="yellow"
              />

              {/* Factor DP */}
              {live ? (
                <details className="rounded-md border border-(--color-line) px-3 py-2">
                  <summary className="cursor-pointer select-none text-xs font-medium text-(--color-ink-soft)">
                    avanzado
                  </summary>
                  <div className="mt-3">{dpSection}</div>
                </details>
              ) : (
                dpSection
              )}
            </div>

            {/* Total */}
            <div className="hidden xl:block mt-auto pt-3">
              <QuoteTotalSummaryCard
                totalUsd={computed.total_usd}
                totalBob={computed.total_bob}
                showBob={effShowBob}
              />
            </div>
          </div>

          <div className="space-y-3">
            {/* Precio negociado: espejo del MSRP; al editarlo se desvincula. */}
            <div>
              <XCell
                label="Compra en china"
                value={state.negotiated_price}
                onChange={(v) =>
                  update({ negotiated_price: v, negotiated_linked: false })
                }
                color="orange"
              />
              {!state.negotiated_linked && (
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-orange-600 dark:text-orange-400">
                  <span>
                    Ahora se usa el precio de compra en China en lugar del MSRP.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      update({
                        negotiated_price: state.fob_or_msrp,
                        negotiated_linked: true,
                      })
                    }
                    className="font-medium underline hover:text-orange-700 dark:hover:text-orange-300"
                  >
                    Volver a usar MSRP
                  </button>
                </p>
              )}
            </div>

            <XCell
              label="Documentos de exportación"
              value={state.export_docs}
              onChange={(v) => update({ export_docs: v })}
              defaultValue={defaults.export_docs}
              color="green"
              defaultSetting={{
                key: 'quote_china_export_docs',
                label: 'Documentos de exportación (China)',
              }}
            />

            <XCell
              label="Transferencia a China"
              value={computed.transfer}
              onChange={(v) => {
                // Base del %: compra China + documentos de exportación.
                const base = effectivePurchase + state.export_docs
                if (base > 0) {
                  update({ transfer_percent: v / base })
                }
              }}
              defaultValue={
                (effectivePurchase + state.export_docs) *
                defaults.transfer_percent
              }
              formulaValue={state.transfer_percent}
              onFormulaChange={(v) => update({ transfer_percent: v })}
              formulaDefaultValue={defaults.transfer_percent}
              formulaHint={`Editar % · ahora: ${(state.transfer_percent * 100).toFixed(2)}% de (compra + docs. exportación)`}
              formulaFormat="pct"
              color="green"
              formulaDefaultSetting={{
                key: 'quote_transfer_percent',
                label: 'Transferencia',
              }}
              onRevert={() =>
                update({ transfer_percent: defaults.transfer_percent })
              }
              onRevertFormula={() =>
                update({ transfer_percent: defaults.transfer_percent })
              }
            />

            <div className="grid grid-cols-2 gap-3">
              <XCell
                label="Grúa"
                value={state.crane}
                onChange={(v) => update({ crane: v })}
                defaultValue={defaults.crane}
                color="green"
                defaultSetting={{ key: 'quote_china_crane', label: 'Grúa' }}
              />
              <XCell
                label="Transporte marítimo"
                value={state.transport}
                onChange={(v) => {
                  markTransportManual()
                  update({ transport: v })
                }}
                onHelp={() => setTransportHelpOpen(true)}
                color="green"
                suggested={transportSuggested}
              />
              <XCell
                label="Desconsolidación"
                value={state.deconsolidation}
                onChange={(v) => update({ deconsolidation: v })}
                defaultValue={defaults.deconsolidation}
                color="green"
                defaultSetting={{
                  key: 'quote_china_deconsolidation',
                  label: 'Desconsolidación',
                }}
              />
              <XCell
                label="Transporte terrestre"
                value={state.land_transport}
                onChange={(v) => update({ land_transport: v })}
                defaultValue={defaults.land_transport}
                color="green"
                defaultSetting={{
                  key: 'quote_china_land_transport',
                  label: 'Transporte terrestre',
                }}
              />
              <div className="col-span-2">
                <XCell
                  label="Comisión"
                  value={state.logistics_commission}
                  onChange={(v) => update({ logistics_commission: v })}
                  onHelp={() => setCommissionHelpOpen(true)}
                  defaultValue={defaults.logistics_commission}
                  color="green"
                  defaultSetting={{
                    key: 'quote_china_logistics_commission',
                    label: 'Comisión logística',
                  }}
                />
              </div>
              <div className="col-span-2">
                <XCell
                  label="Documentos de ingreso"
                  value={state.entry_docs}
                  onChange={(v) => update({ entry_docs: v })}
                  defaultValue={defaults.entry_docs}
                  color="green"
                  defaultSetting={{
                    key: 'quote_china_entry_docs',
                    label: 'Documentos de ingreso (China)',
                  }}
                />
              </div>
            </div>

            {/* Póliza (USD): por fórmula, editarla pregunta si pasa a ser
              independiente o si se ajusta la compra (como USA); manual, se
              edita directo. */}
            <PolicyCell
              value={computed.poliza_usd}
              manual={policyManual}
              onMakeManual={(v) => update({ policy_manual_usd: v })}
              onAdjustPurchase={(newTotal) => {
                const newFob = solvePurchaseFromPoliza({
                  newTotal,
                  policyTotal: computed.poliza.computed_policy,
                  gaPercent: state.ga_percent,
                  ivaPercent: state.iva_percent,
                  icePercent: state.ice_percent,
                  gasolineDpFactor: state.gasoline_dp_factor,
                  flete: state.flete,
                  gtoPto: state.gto_pto,
                  gtoGarage: state.gto_garage,
                  utility: state.utility,
                  surePercent: state.sure_percent,
                })
                if (newFob !== null) {
                  setPurchase(newFob)
                }
              }}
              onRecalculate={() => update({ policy_manual_usd: null })}
            />
          </div>
        </div>

        {/* Impuestos */}
        {taxCells}

        {/* Configuración avanzada (debajo de los impuestos) */}
        <AdvancedChinaConfig
          state={state}
          defaults={defaults}
          update={update}
          cif={computed.poliza.computed_cif}
          policyTotal={computed.poliza.computed_policy}
          modified={advancedModified}
          onReset={resetAdvanced}
          policyManual={policyManual}
        />

        {/* Total */}
        <div className="xl:hidden">
          <QuoteTotalSummaryCard
            totalUsd={computed.total_usd}
            totalBob={computed.total_bob}
            showBob={effShowBob}
          />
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
          Guardar cotización
        </button>
        {saveError && (
          <p className="text-sm text-(--color-rust)">{saveError}</p>
        )}
      </div>
    </>
  )

  return (
    <>
      <div className="mx-auto w-full space-y-4">{centerZone}</div>

      {/* ── Modales de datos ─────────────────────────────────────────────── */}
      <Drawer
        open={catalogModalOpen}
        onClose={() => setCatalogModalOpen(false)}
        title="Catálogo"
        size="lg"
      >
        <CatalogTab
          title={state.title}
          onTitleChange={(t) => update({ title: t })}
          categories={categories.filter((c) => c.is_active)}
          selectedVehicle={selectedVehicle}
          onSelect={handleSelectCatalogVehicle}
          onUnlink={unlinkCatalogVehicle}
          canManageCatalog={canManageCatalog}
          refreshToken={catalogRefreshToken}
          onCreate={() => setVehicleModal({ open: true, vehicle: null })}
          onEditSelected={() => {
            if (selectedVehicle) {
              setVehicleModal({ open: true, vehicle: selectedVehicle })
            }
          }}
        />
      </Drawer>

      <Drawer
        open={officeModalOpen}
        onClose={() => setOfficeModalOpen(false)}
        title="Vehículo de Oficina"
        size="lg"
      >
        <OfficeVehiclePicker
          selectedId={state.office_vehicle_id}
          live={live}
          onSelect={(v) =>
            update({
              office_vehicle_id: v?.id ?? null,
              ...(v && !state.title.trim() ? { title: v.title } : {}),
            })
          }
        />
      </Drawer>

      <Drawer
        open={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        title="Invoice"
        size="lg"
      >
        <InvoiceTab state={state} update={update} live={live} />
      </Drawer>

      <Drawer
        open={clientModalOpen}
        onClose={() => setClientModalOpen(false)}
        title="Cliente"
        size="lg"
      >
        <QuoteClientTab
          selectedLead={selectedLead}
          onSelect={setSelectedLead}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
        />
      </Drawer>

      {/* ── Modal CRUD de catálogo (admin/owner) ────────────────────────── */}
      {canManageCatalog && vehicleModal.open && (
        <CatalogVehicleModal
          key={vehicleModal.vehicle?.id ?? 'new'}
          open
          onClose={() => setVehicleModal({ open: false, vehicle: null })}
          categories={categories}
          defaultCategoryId={selectedVehicle?.category_id}
          vehicle={vehicleModal.vehicle}
          onSaved={(id) => {
            setCatalogRefreshToken((t) => t + 1)
            if (id) {
              fetchCatalogVehicleById(id)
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

      {/* ── Vista previa ─────────────────────────────────────────────────── */}
      <Modal
        open={showPreview}
        onClose={() => setShowPreview(false)}
        title="Vista previa de la cotización"
        maxWidth="max-w-[996.5px]"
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

      {/* ── Modal ayuda de transporte (valores China) ───────────────────── */}
      <ChinaTransportModal
        open={transportHelpOpen}
        onClose={() => setTransportHelpOpen(false)}
        onSelect={(price) => {
          markTransportManual()
          update({ transport: price })
        }}
      />

      {/* ── Modal ayuda de comisiones (valores China) ───────────────────── */}
      <ChinaCommissionModal
        open={commissionHelpOpen}
        onClose={() => setCommissionHelpOpen(false)}
        onSelect={(total) => update({ logistics_commission: total })}
      />

      {/* ── Referencia de impuestos (reutiliza el modal de USA) ──────────── */}
      <TaxModal
        open={taxHelpOpen && !policyManual}
        onClose={() => setTaxHelpOpen(false)}
        onSelectGa={(v) => {
          markTaxManual('ga')
          update({ ga_percent: v })
        }}
        onSelectIva={(v) => {
          markTaxManual('iva')
          update({ iva_percent: v })
        }}
        onSelectIce={(v) => {
          markTaxManual('ice')
          update({ ice_percent: v })
        }}
      />

      {/* ── Factores de depreciación ──────────────────────────────────────── */}
      <DepreciationModal
        open={depreciationHelpOpen}
        onClose={() => setDepreciationHelpOpen(false)}
        initialScope={chinaDepreciationScope}
      />
    </>
  )
}
