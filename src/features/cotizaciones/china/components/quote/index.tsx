'use client'

import { useState } from 'react'
import { Loader2, Pencil, Save, Ship, UserRound, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import { Modal } from '@/components/ui/modal'
import { DetailTabs } from '@/components/ui/detail-tabs'
import { XCell } from '@/features/cotizaciones/components/x-cell'
import { TaxModal } from '@/features/cotizaciones/components/tax-modal'
import { DP_BY_YEAR_CHINA } from '@/features/cotizaciones/depreciation'
import { ChinaTransportModal } from '@/features/cotizaciones/china/components/quote/transport-modal'
import { ChinaCommissionModal } from '@/features/cotizaciones/china/components/quote/commission-modal'
import { ChinaQuoteExportCard } from '@/features/cotizaciones/china/components/quote/client-quote-result-image'
import { CatalogVehicleModal } from '@/features/cotizaciones/china/components/quote/catalog-vehicle-modal'
import { CatalogPickerList } from '@/features/cotizaciones/china/components/quote/catalog-picker-list'
import { QuoteTitleField } from '@/features/cotizaciones/components/quote-title-field'
import { ChinaTotalCard } from '@/features/cotizaciones/china/components/quote/china-total-card'
import { AdvancedChinaConfig } from '@/features/cotizaciones/china/components/quote/advanced-china-config'
import { useChinaQuote } from '@/features/cotizaciones/china/hooks/use-china-quote'
import { solvePurchaseFromPoliza } from '@/features/cotizaciones/lib/poliza'
import { QuoteWizardShell } from '@/features/cotizaciones/components/quote-wizard-shell'
import {
  QuoteConfigHeader,
  type ImportSource,
} from '@/features/cotizaciones/components/quote-config-header'
import { QuoteClientTab } from '@/features/cotizaciones/components/quote-client-tab'
import type {
  AppSettings,
  CatalogCategory,
  CatalogVehicle,
  LeadSafe,
} from '@/types/database'
import type {
  CatalogVehicleCard,
  ExchangeMode,
} from '@/features/cotizaciones/types'
import type { ChinaPrefill } from '@/features/cotizaciones/china/types'

// API pública de la carpeta: el wizard + su prefill (lo consumen
// new-quote-switcher y la página /cotizaciones/nuevo).
export type { ChinaPrefill }

export function ChinaQuote({
  settings,
  categories,
  vehicles,
  leads,
  prefill,
  asesor = '—',
  canManageCatalog = false,
  source,
  onSourceChange,
  exchangeMode,
  onExchangeModeChange,
  showBob,
  onShowBobChange,
}: {
  settings: AppSettings
  categories: CatalogCategory[]
  vehicles: CatalogVehicleCard[]
  leads: Pick<LeadSafe, 'id' | 'full_name'>[]
  prefill?: ChinaPrefill | undefined
  asesor?: string
  canManageCatalog?: boolean
  source: ImportSource
  onSourceChange: (s: ImportSource) => void
  exchangeMode: ExchangeMode
  onExchangeModeChange: (m: ExchangeMode) => void
  showBob: boolean
  onShowBobChange: (v: boolean) => void
}) {
  const live = useLive()
  const effExchangeMode: ExchangeMode = live ? 'blue' : exchangeMode
  const effShowBob = live ? false : showBob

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
    activeVehicles,
    selectedVehicle,
    selectCatalogVehicle,
    saving,
    saveError,
    handleSave,
    advancedModified,
    resetAdvanced,
    exportData,
    logoBase64,
  } = useChinaQuote({
    settings,
    vehicles,
    prefill,
    asesor,
    exchangeMode: effExchangeMode,
    showBob: effShowBob,
  })

  const [showPreview, setShowPreview] = useState(false)
  const [transportHelpOpen, setTransportHelpOpen] = useState(false)
  const [commissionHelpOpen, setCommissionHelpOpen] = useState(false)
  const [taxHelpOpen, setTaxHelpOpen] = useState(false)
  const [showDpTableModal, setShowDpTableModal] = useState(false)
  const [vehicleModal, setVehicleModal] = useState<{
    open: boolean
    vehicle: CatalogVehicle | null
  }>({ open: false, vehicle: null })

  // ── Impuestos GA/IVA/ICE (izquierda en desktop · centro en mobile) ───────
  const taxCells = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <XCell
        label="GA %"
        value={state.ga_percent}
        onChange={(v) => update({ ga_percent: v })}
        defaultValue={defaults.ga_percent}
        format="pct"
        inputStep={0.001}
        formulaValue={computed.poliza.computed_tax_ga}
        onFormulaChange={(v) =>
          update({
            ga_percent:
              computed.poliza.computed_cif > 0
                ? v / computed.poliza.computed_cif
                : state.ga_percent,
          })
        }
        formulaFormat="usd"
        formulaHint="Editar monto GA en USD (recalcula el %)"
        onHelp={() => setTaxHelpOpen(true)}
      />
      <XCell
        label="IVA %"
        value={state.iva_percent}
        onChange={(v) => update({ iva_percent: v })}
        defaultValue={defaults.iva_percent}
        format="pct"
        inputStep={0.001}
        formulaValue={computed.poliza.computed_tax_iva}
        onFormulaChange={(v) =>
          update({
            iva_percent:
              taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.iva_percent,
          })
        }
        formulaFormat="usd"
        formulaHint="Editar monto IVA en USD (recalcula el %)"
        onHelp={() => setTaxHelpOpen(true)}
      />
      <XCell
        label="ICE %"
        value={state.ice_percent}
        onChange={(v) => update({ ice_percent: v })}
        defaultValue={defaults.ice_percent}
        format="pct"
        color="green"
        inputStep={0.001}
        formulaValue={computed.poliza.computed_tax_ice}
        onFormulaChange={(v) =>
          update({
            ice_percent:
              taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.ice_percent,
          })
        }
        formulaFormat="usd"
        formulaHint="Editar monto ICE en USD (recalcula el %)"
        onHelp={() => setTaxHelpOpen(true)}
      />
    </div>
  )

  // ── ZONA IZQUIERDA: configuración ────────────────────────────────────────
  const configZone = (
    <div className="card p-5 space-y-5">
      <QuoteConfigHeader
        source={source}
        onSourceChange={onSourceChange}
        exchangeMode={exchangeMode}
        onExchangeModeChange={onExchangeModeChange}
        showBob={showBob}
        onShowBobChange={onShowBobChange}
        live={live}
      />

      {/* Configuración avanzada (acordeón, cerrado) */}
      <AdvancedChinaConfig
        state={state}
        defaults={defaults}
        update={update}
        cif={computed.poliza.computed_cif}
        policyTotal={computed.poliza.computed_policy}
        modified={advancedModified}
        onReset={resetAdvanced}
      />
    </div>
  )

  // ── ZONA CENTRAL: formulario principal + guardar ─────────────────────────
  const centerZone = (
    <>
      <div className="card space-y-3 p-5">
        <h2 className="text-sm md:text-md font-semibold text-center">
          CHINA{' '}
          <span
            className="text-xs text-brand-500 hover:underline cursor-pointer"
            onClick={() => setShowPreview(true)}
          >
            (Vista previa)
          </span>
        </h2>
        <hr />

        {/* Título de la cotización (sincronizado con el de la columna derecha) */}
        <QuoteTitleField
          title={state.title}
          onTitleChange={(t) => update({ title: t })}
          label="Título / vehículo"
          {...(canManageCatalog
            ? {
                onCreate: () => setVehicleModal({ open: true, vehicle: null }),
                createTitle: 'Crear en catálogo',
              }
            : {})}
        />

        <div className="grid gap-5 grid-cols-1 xl:grid-cols-2">
          <div className="flex h-full flex-col">
            <div className="space-y-3">
              {/* Tipos de cambio */}
              <div className={`grid grid-cols-1 2xl:grid-cols-2 gap-3`}>
                <XCell
                  label={live ? 'Dólar oficial' : 'Dólar oficial (Bs)'}
                  value={state.official_dollar}
                  onChange={(v) => update({ official_dollar: v })}
                  defaultValue={defaults.official_dollar}
                  format="raw"
                  inputStep={0.01}
                  color="yellow"
                />
                <XCell
                  label={live ? 'Dólar paralelo' : 'Dólar paralelo (Bs)'}
                  value={state.blue_dollar}
                  onChange={(v) => update({ blue_dollar: v })}
                  defaultValue={defaults.blue_dollar}
                  format="raw"
                  inputStep={0.01}
                  color="yellow"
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
              {(() => {
                const dpCell = (
                  <XCell
                    label="FACTOR DP GASOLINA"
                    value={state.gasoline_dp_factor}
                    onChange={(v) => update({ gasoline_dp_factor: v })}
                    defaultValue={defaults.gasoline_dp_factor}
                    format="raw"
                    inputStep={0.01}
                    onHelp={() => setShowDpTableModal(true)}
                  />
                )

                return live ? (
                  <details className="rounded-md border border-(--color-line) px-3 py-2">
                    <summary className="cursor-pointer select-none text-xs font-medium text-(--color-ink-soft)">
                      avanzado
                    </summary>
                    <div className="mt-3">{dpCell}</div>
                  </details>
                ) : (
                  dpCell
                )
              })()}
            </div>

            {/* Total */}
            <div className="hidden xl:block mt-auto pt-3">
              <ChinaTotalCard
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
              />
              <XCell
                label="Transporte"
                value={state.transport}
                onChange={(v) => update({ transport: v })}
                onHelp={() => setTransportHelpOpen(true)}
                color="green"
              />
              <XCell
                label="Comisión"
                value={state.logistics_commission}
                onChange={(v) => update({ logistics_commission: v })}
                onHelp={() => setCommissionHelpOpen(true)}
                defaultValue={defaults.logistics_commission}
                color="green"
              />
              <XCell
                label="Documentos de ingreso"
                value={state.entry_docs}
                onChange={(v) => update({ entry_docs: v })}
                defaultValue={defaults.entry_docs}
                color="green"
              />
            </div>

            {/* Póliza (USD) — editar ajusta la compra (como USA) */}
            <XCell
              label="Póliza (USD)"
              value={computed.poliza_usd}
              onChange={(newTotal) => {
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
              color="yellow"
            />
          </div>
        </div>

        {/* Impuestos */}
        {taxCells}

        {/* Total */}
        <div className="xl:hidden">
          <ChinaTotalCard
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

  // ── ZONA DERECHA: tabs de datos ──────────────────────────────────────────
  const dataZone = (
    <DetailTabs
      ariaLabel="Datos de la cotización"
      tabs={[
        {
          key: 'catalog',
          label: 'Catálogo',
          showLabel: false,
          icon: <Ship size={14} />,
          complete: selectedVehicle != null,
          content: (
            <div className="space-y-3">
              <QuoteTitleField
                title={state.title}
                onTitleChange={(t) => update({ title: t })}
                label="Título / vehículo"
                {...(canManageCatalog
                  ? {
                      onCreate: () =>
                        setVehicleModal({ open: true, vehicle: null }),
                      createTitle: 'Crear en catálogo',
                    }
                  : {})}
              />

              {selectedVehicle && (
                <div className="flex items-center gap-2 rounded-lg border border-(--color-line) p-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {selectedVehicle.description}
                    </p>
                    <p className="truncate text-xs text-(--color-ink-faint)">
                      Vinculado al catálogo · el título y la compra son
                      editables.
                    </p>
                  </div>
                  {canManageCatalog && (
                    <button
                      type="button"
                      onClick={() =>
                        setVehicleModal({
                          open: true,
                          vehicle: selectedVehicle,
                        })
                      }
                      className="btn btn-ghost btn-sm"
                      title="Editar ítem del catálogo"
                    >
                      <Pencil size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => update({ catalog_vehicle_id: null })}
                    className="btn btn-ghost btn-sm"
                    title="Desvincular del catálogo"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <CatalogPickerList
                vehicles={activeVehicles}
                categories={categories.filter((c) => c.is_active)}
                selectedId={selectedVehicle?.id}
                onSelect={selectCatalogVehicle}
                onOpenDetail={selectCatalogVehicle}
              />
            </div>
          ),
        },
        {
          key: 'client',
          label: 'Cliente',
          showLabel: false,
          icon: <UserRound size={14} />,
          complete: selectedLead != null,
          content: (
            <QuoteClientTab
              leads={leads}
              selectedLead={selectedLead}
              onSelect={setSelectedLead}
            />
          ),
        },
      ]}
    />
  )

  return (
    <>
      <QuoteWizardShell
        config={configZone}
        center={centerZone}
        data={dataZone}
      />

      {/* ── Modal CRUD de catálogo (admin/owner) ────────────────────────── */}
      {canManageCatalog && vehicleModal.open && (
        <CatalogVehicleModal
          key={vehicleModal.vehicle?.id ?? 'new'}
          open
          onClose={() => setVehicleModal({ open: false, vehicle: null })}
          categories={categories}
          defaultCategoryId={selectedVehicle?.category_id}
          vehicle={vehicleModal.vehicle}
        />
      )}

      {/* ── Vista previa ─────────────────────────────────────────────────── */}
      <Modal
        open={showPreview}
        onClose={() => setShowPreview(false)}
        title="Vista previa de la cotización"
        maxWidth="max-w-[995px]"
      >
        <div className="overflow-x-auto">
          <ChinaQuoteExportCard data={{ ...exportData, logoUrl: logoBase64 }} />
        </div>
      </Modal>

      {/* ── Tabla de factor DP por año ─────────────────────────────────────── */}
      <Modal
        open={showDpTableModal}
        onClose={() => setShowDpTableModal(false)}
        title="Factor DP por año"
        size="sm"
      >
        <div className="flex flex-wrap gap-1.5">
          {DP_BY_YEAR_CHINA.map(({ year, factor }) => (
            <button
              key={year}
              type="button"
              onClick={() => {
                update({ gasoline_dp_factor: factor })
                setShowDpTableModal(false)
              }}
              className={cn(
                'rounded border px-3 py-1.5 text-sm transition-colors',
                state.gasoline_dp_factor === factor
                  ? 'border-(--color-copper) bg-(--color-copper)/10 text-(--color-copper)'
                  : 'border-(--color-line) hover:border-(--color-copper)/50',
              )}
              title={`Factor ${factor}`}
            >
              {year}
            </button>
          ))}
        </div>
      </Modal>

      {/* ── Modal ayuda de transporte (valores China) ───────────────────── */}
      <ChinaTransportModal
        open={transportHelpOpen}
        onClose={() => setTransportHelpOpen(false)}
        onSelect={(price) => update({ transport: price })}
      />

      {/* ── Modal ayuda de comisiones (valores China) ───────────────────── */}
      <ChinaCommissionModal
        open={commissionHelpOpen}
        onClose={() => setCommissionHelpOpen(false)}
        onSelect={(total) => update({ logistics_commission: total })}
      />

      {/* ── Referencia de impuestos (reutiliza el modal de USA) ──────────── */}
      <TaxModal
        open={taxHelpOpen}
        onClose={() => setTaxHelpOpen(false)}
        onSelectGa={(v) => update({ ga_percent: v })}
        onSelectIva={(v) => update({ iva_percent: v })}
        onSelectIce={(v) => update({ ice_percent: v })}
      />
    </>
  )
}
