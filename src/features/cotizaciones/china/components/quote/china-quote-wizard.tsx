'use client'

import { useState } from 'react'
import { Loader2, Save } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import { Modal } from '@/components/ui/modal'
import { XCell } from '@/features/cotizaciones/components/x-cell'
import { LeadCombobox } from '@/features/cotizaciones/components/lead-combobox'
import { TaxModal } from '@/features/cotizaciones/components/tax-modal'
import { DP_BY_YEAR_CHINA } from '@/features/cotizaciones/depreciation'
import { ChinaTransportModal } from '@/features/cotizaciones/china/components/quote/transport-modal'
import { ChinaCommissionModal } from '@/features/cotizaciones/china/components/quote/commission-modal'
import { ChinaQuoteExportCard } from '@/features/cotizaciones/china/components/quote/client-quote-result-image'
import { CatalogVehicleModal } from '@/features/cotizaciones/china/components/quote/catalog-vehicle-modal'
import { CatalogTitleInput } from '@/features/cotizaciones/china/components/quote/catalog-title-input'
import { CatalogPickerModal } from '@/features/cotizaciones/china/components/quote/catalog-picker-modal'
import { ChinaTotalCard } from '@/features/cotizaciones/china/components/quote/china-total-card'
import { AdvancedChinaConfig } from '@/features/cotizaciones/china/components/quote/advanced-china-config'
import { useChinaQuote } from '@/features/cotizaciones/china/hooks/use-china-quote'
import type {
  AppSettings,
  CatalogCategory,
  CatalogVehicle,
} from '@/types/database'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import type { ChinaPrefill } from '@/features/cotizaciones/china/types'

export function ChinaQuoteWizard({
  settings,
  categories,
  vehicles,
  prefill,
  asesor = '—',
  canManageCatalog = false,
  exchangeMode,
  showBob,
}: {
  settings: AppSettings
  categories: CatalogCategory[]
  vehicles: CatalogVehicleCard[]
  prefill?: ChinaPrefill | undefined
  asesor?: string
  canManageCatalog?: boolean
  exchangeMode: 'official' | 'blue' | 'both'
  showBob: boolean
}) {
  const live = useLive()
  const {
    defaults,
    state,
    update,
    setKind,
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
    exchangeMode,
    showBob,
  })

  const [showPreview, setShowPreview] = useState(false)
  const [clientModalOpen, setClientModalOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [transportHelpOpen, setTransportHelpOpen] = useState(false)
  const [commissionHelpOpen, setCommissionHelpOpen] = useState(false)
  const [taxHelpOpen, setTaxHelpOpen] = useState(false)
  const [vehicleModal, setVehicleModal] = useState<{
    open: boolean
    vehicle: CatalogVehicle | null
  }>({ open: false, vehicle: null })

  return (
    <div className="space-y-4">
      <div className="card p-5">
        {/* ── Título inteligente (buscador de catálogo) ─────────────────── */}
        <CatalogTitleInput
          title={state.title}
          onTitleChange={(t) => update({ title: t })}
          vehicles={activeVehicles}
          selectedVehicle={selectedVehicle}
          onSelectVehicle={selectCatalogVehicle}
          onUnlink={() => update({ catalog_vehicle_id: null })}
          onBrowse={() => setPickerOpen(true)}
          canManageCatalog={canManageCatalog}
          onCreate={() => setVehicleModal({ open: true, vehicle: null })}
          onEdit={() =>
            selectedVehicle &&
            setVehicleModal({ open: true, vehicle: selectedVehicle })
          }
          kind={state.kind}
          onToggleKind={() =>
            setKind(state.kind === 'preliminary' ? 'final' : 'preliminary')
          }
          selectedLead={selectedLead}
          onOpenClient={() => setClientModalOpen(true)}
          onShowPreview={() => setShowPreview(true)}
        />

        {/* ── Dos columnas (referencia / costos) ────────────────────────── */}
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          {/* Columna referencia */}
          <div className="flex flex-col justify-between gap-6">
            <div className="space-y-3">
              {(() => {
                // const mode = (settings.quote_exchange_mode as "official" | "blue" | "both") ?? "both";
                // const showOfficial = mode === "official" || mode === "both";
                // const showBlue = mode === "blue" || mode === "both";
                // const cols = showOfficial && showBlue ? "grid-cols-2" : "grid-cols-1";
                const cols = 'grid-cols-2'
                return (
                  <div className={`grid ${cols} gap-3`}>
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
                )
              })()}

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

              {(() => {
                const dpBlock = (
                  <div>
                    <XCell
                      label="FACTOR DP GASOLINA"
                      value={state.gasoline_dp_factor}
                      onChange={(v) => update({ gasoline_dp_factor: v })}
                      defaultValue={defaults.gasoline_dp_factor}
                      format="raw"
                      inputStep={0.01}
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {DP_BY_YEAR_CHINA.map(({ year, factor }) => (
                        <button
                          key={year}
                          type="button"
                          onClick={() => update({ gasoline_dp_factor: factor })}
                          className={cn(
                            'rounded border px-2 py-0.5 text-xs transition-colors',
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
                  </div>
                )
                return live ? (
                  <details className="rounded-md border border-(--color-line) px-3 py-2">
                    <summary className="cursor-pointer select-none text-xs font-medium text-(--color-ink-soft)">
                      Configuración avanzada
                    </summary>
                    <div className="mt-3">{dpBlock}</div>
                  </details>
                ) : (
                  dpBlock
                )
              })()}
            </div>

            {/* Total — desktop */}
            <div className="hidden md:block">
              <ChinaTotalCard
                totalUsd={computed.total_usd}
                totalBob={computed.total_bob}
              />
            </div>
          </div>

          {/* Columna costos (componentes a TC paralelo) */}
          <div className="space-y-3">
            {/* Precio negociado: espejo del MSRP; al editarlo se desvincula y
                reemplaza al MSRP en el cálculo. */}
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
                // Editar el total recalcula el % (bilateral).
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
                const T =
                  state.ga_percent +
                  (1 + state.ga_percent) *
                    (state.ice_percent + state.iva_percent)
                if (T <= 0 || state.gasoline_dp_factor <= 0) {
                  return
                }
                const targetCif =
                  (newTotal - computed.poliza.computed_policy) / T
                const cifFixed =
                  state.flete + state.gto_pto + state.gto_garage + state.utility
                const newFob =
                  (targetCif - cifFixed) /
                  (1 + state.sure_percent) /
                  state.gasoline_dp_factor
                if (newFob >= 0) {
                  setPurchase(newFob)
                }
              }}
              color="yellow"
            />
          </div>
        </div>

        {/* ── Impuestos bolivianos ──────────────────────────────────────── */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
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

        {/* Total — mobile */}
        <div className="mt-6 md:hidden">
          <ChinaTotalCard
            totalUsd={computed.total_usd}
            totalBob={computed.total_bob}
          />
        </div>
      </div>

      {/* ── Configuración avanzada ───────────────────────────────────────── */}
      <AdvancedChinaConfig
        state={state}
        defaults={defaults}
        update={update}
        cif={computed.poliza.computed_cif}
        policyTotal={computed.poliza.computed_policy}
        modified={advancedModified}
        onReset={resetAdvanced}
      />

      {/* ── Guardar ──────────────────────────────────────────────────────── */}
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

      {/* ── Modal cliente ───────────────────────────────────────────────── */}
      <Modal
        open={clientModalOpen}
        onClose={() => setClientModalOpen(false)}
        title="Asignar cliente / lead"
        size="full"
      >
        <LeadCombobox
          value={selectedLead}
          onChange={(lead) => {
            setSelectedLead(lead)
            if (lead) {
              setClientModalOpen(false)
            }
          }}
        />
        {selectedLead && (
          <button
            type="button"
            onClick={() => {
              setSelectedLead(null)
              setClientModalOpen(false)
            }}
            className="mt-3 w-full text-center text-sm text-red-500 hover:text-red-600"
          >
            Quitar cliente asignado
          </button>
        )}
      </Modal>

      {/* ── Modal examinar catálogo ─────────────────────────────────────── */}
      <CatalogPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        categories={categories.filter((c) => c.is_active)}
        vehicles={activeVehicles}
        onPick={(v) => {
          selectCatalogVehicle(v)
          setPickerOpen(false)
        }}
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
      >
        <div className="overflow-x-auto">
          <ChinaQuoteExportCard data={{ ...exportData, logoUrl: logoBase64 }} />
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
    </div>
  )
}
