'use client'

import { useState } from 'react'
import { Eye, Loader2, Lock, Save, Settings2, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import { Drawer } from '@/components/ui/drawer'
import { Modal } from '@/components/ui/modal'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { XCell } from '@/features/cotizaciones/components/x-cell'
import { TaxModal } from '@/features/cotizaciones/components/tax-modal'
import { DepreciationModal } from '@/features/cotizaciones/components/depreciation-modal'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import {
  QuoteConfigHeader,
  type ImportSource,
} from '@/features/cotizaciones/components/quote-config-header'
import { QuoteSectionButton } from '@/features/cotizaciones/components/quote-section-button'
import { QuoteClientTab } from '@/features/cotizaciones/components/quote-client-tab'
import { QuoteTitleField } from '@/features/cotizaciones/components/quote-title-field'
import {
  DEALER_POLICY_COPY,
  POLICY_MANUAL_DISABLED_REASON,
  PolicyCell,
  policyManualCellProps,
} from '@/features/cotizaciones/components/policy-cell'
import { solvePurchaseFromPoliza } from '@/features/cotizaciones/lib/poliza'
import { DEALER_PRELIMINARY_ONLY } from '@/features/cotizaciones/lib/quote-validation'
import { resolveDepreciationTable } from '@/features/cotizaciones/depreciation'
import {
  quoteExchangeLabels,
  rateForMode,
} from '@/features/configuracion/lib/quote-settings'
import type { DealerFormulaParams } from '@/features/configuracion/lib/quote-formula'
import {
  DEALER_CONTAINERS,
  isDealerContainer,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import {
  CardTemplateUnavailable,
  QuoteCard,
} from '@/features/cotizaciones/components/quote-card-template'
import { usePublishedCardTemplate } from '@/features/cotizaciones/hooks/use-resolved-card-template'
import type { CardContext } from '@/features/share/quote-card-definition'
import { useDealerQuote } from '@/features/cotizaciones/dealer/hooks/use-dealer-quote'
import { AdvancedDealerConfig } from '@/features/cotizaciones/dealer/components/quote/advanced-dealer-config'
import { DealerTotalCard } from '@/features/cotizaciones/dealer/components/quote/dealer-total-card'
import { DealerTransportModal } from '@/features/cotizaciones/dealer/components/quote/transport-modal'
import type { AppSettings } from '@/types/database'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { DealerPrefill } from '@/features/cotizaciones/dealer/types'

// API pública de la carpeta: el cotizador + su prefill.
export type { DealerPrefill }

const CONTAINER_OPTIONS = DEALER_CONTAINERS.map((c) => ({
  value: String(c),
  label: c === 20 ? '20 Tn · 1 vehículo' : '40 Tn · 2 vehículos',
}))

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-semibold tracking-wide text-(--color-ink-faint) uppercase">
      {children}
    </p>
  )
}

/**
 * Cotizador Compra dealer USA (`import_source = 'dealer'`): un vehículo que se
 * compra directo a un dealer en EE. UU. Sin vehículo vinculado —el título es
 * lo único que lo identifica— y sólo preventa: cuando se compra, se crea el
 * vehículo USA y la final se cotiza ahí.
 *
 * Misma estructura que el cotizador USA en desktop (dos columnas, impuestos a
 * todo el ancho y «avanzado» debajo): a la izquierda tipos de cambio, valor
 * tabla y factor DP; a la derecha el lado Estados Unidos (al PARALELO, con
 * transporte y export híbrido según el contenedor) y la póliza (al cambio
 * OFICIAL, con el motor de póliza de USA o un monto manual). Los ⚙ de este
 * cotizador escriben en la serie de fórmula `dealer`, nunca en la de USA.
 */
export function DealerQuote({
  settings,
  formula,
  formulaVersionId,
  prefill,
  asesor,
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
  formula: DealerFormulaParams
  formulaVersionId: string | null
  prefill?: DealerPrefill | undefined
  asesor: string
  /** Si viene, se está EDITANDO esa cotización. */
  editQuoteId?: string | undefined
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  source: ImportSource
  onSourceChange: (s: ImportSource) => void
  exchangeMode: ExchangeMode
  onExchangeModeChange: (m: ExchangeMode) => void
  showBob: boolean
  onShowBobChange: (v: boolean) => void
}) {
  const live = useLive()
  const { depreciation, canEdit } = useQuoteDefaults()
  const effExchangeMode: ExchangeMode = live ? 'blue' : exchangeMode
  const effShowBob = live ? false : showBob
  const exchangeLabels = quoteExchangeLabels(settings)

  const {
    defaults,
    state,
    update,
    advancedModified,
    resetAdvanced,
    setContainer,
    computed,
    cardContext,
    logoBase64,
    selectedLead,
    setSelectedLead,
    saving,
    saveError,
    handleSave,
  } = useDealerQuote({
    settings,
    formula,
    formulaVersionId,
    prefill,
    exchangeMode: effExchangeMode,
    showBob: effShowBob,
    asesor,
    hideCurrency: live,
    editQuoteId,
  })

  // Plantilla publicada de dealer, para la vista previa de una cotización que
  // todavía no existe — ver `usePublishedCardTemplate`.
  const previewCardTemplate = usePublishedCardTemplate('dealer')
  const [showPreview, setShowPreview] = useState(false)

  const [clientOpen, setClientOpen] = useState(false)
  const [taxHelpOpen, setTaxHelpOpen] = useState(false)
  const [transportHelpOpen, setTransportHelpOpen] = useState(false)
  const [depreciationHelpOpen, setDepreciationHelpOpen] = useState(false)

  const blueFieldWord = rateForMode(
    effExchangeMode,
    { official: state.official_dollar, parallel: state.blue_dollar },
    exchangeLabels,
  ).parallelFieldLabel.toLowerCase()

  // Póliza fijada a mano: lo que sólo la alimenta queda visible pero
  // deshabilitado, igual que en China.
  const policyManual = state.policy_manual_usd !== null
  const policyCellProps = policyManualCellProps(policyManual)
  const { poliza } = computed
  const taxBaseAfterGa = poliza.computed_cif + poliza.computed_tax_ga
  // Las pills de depreciación de USA (autos): mismo motor de póliza.
  const dpTable = resolveDepreciationTable(depreciation, 'usa', 'usa')

  const transportKey =
    state.container === 20
      ? 'quote_dealer_transport_20'
      : 'quote_dealer_transport_40'
  const hybridKey =
    state.container === 20
      ? 'quote_dealer_hybrid_export_20'
      : 'quote_dealer_hybrid_export_40'
  const hybridEnabled = state.hybrid_export_cost !== null

  // IVA e ICE comparten la misma base (CIF + GA).
  const taxCells = (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
      <XCell
        label="IVA %"
        value={state.iva_percent}
        onChange={(v) => update({ iva_percent: v })}
        defaultValue={defaults.iva_percent}
        format="pct"
        inputStep={0.001}
        formulaValue={poliza.computed_tax_iva}
        onFormulaChange={(v) =>
          update({
            iva_percent:
              taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.iva_percent,
          })
        }
        formulaFormat="usd"
        formulaHint="Editar monto IVA en USD (recalcula el %)"
        onHelp={() => setTaxHelpOpen(true)}
        defaultSetting={{ key: 'quote_iva_percent', label: 'IVA' }}
        {...policyCellProps}
      />
      <XCell
        label="GA %"
        value={state.ga_percent}
        onChange={(v) => update({ ga_percent: v })}
        defaultValue={defaults.ga_percent}
        format="pct"
        inputStep={0.001}
        formulaValue={poliza.computed_tax_ga}
        onFormulaChange={(v) =>
          update({
            ga_percent:
              poliza.computed_cif > 0
                ? v / poliza.computed_cif
                : state.ga_percent,
          })
        }
        formulaFormat="usd"
        formulaHint="Editar monto GA en USD (recalcula el %)"
        onHelp={() => setTaxHelpOpen(true)}
        defaultSetting={{ key: 'quote_ga_percent', label: 'GA' }}
        {...policyCellProps}
      />
      <XCell
        label="ICE %"
        value={state.ice_percent}
        onChange={(v) => update({ ice_percent: v })}
        defaultValue={defaults.ice_percent}
        format="pct"
        color="green"
        inputStep={0.001}
        formulaValue={poliza.computed_tax_ice}
        onFormulaChange={(v) =>
          update({
            ice_percent:
              taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.ice_percent,
          })
        }
        formulaFormat="usd"
        formulaHint="Editar monto ICE en USD (recalcula el %)"
        onHelp={() => setTaxHelpOpen(true)}
        defaultSetting={{ key: 'quote_ice_percent', label: 'ICE' }}
        {...policyCellProps}
      />
    </div>
  )

  const totalCard = (
    <DealerTotalCard
      computed={computed}
      exchangeMode={effExchangeMode}
      showBob={effShowBob}
    />
  )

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

      <div className="flex flex-wrap items-center gap-2">
        <QuoteSectionButton
          icon={<UserRound size={14} />}
          label="Cliente"
          complete={selectedLead != null}
          valueLabel={selectedLead?.name}
          onClick={() => setClientOpen(true)}
        />
        <QuoteSectionButton
          icon={<Eye size={14} />}
          label="Vista previa"
          onClick={() => setShowPreview(true)}
        />
        {/* Sin «Invoice» ni «final»: una compra dealer es sólo preventa. */}
        <span
          className="badge inline-flex items-center gap-1 text-xs"
          title={DEALER_PRELIMINARY_ONLY}
          data-testid="dealer-preliminary-only"
        >
          <Lock size={11} />
          Sólo preventa
        </span>
      </div>

      <div className="card space-y-3 p-5">
        <QuoteTitleField
          title={state.title}
          onTitleChange={(t) => update({ title: t })}
          label="Vehículo (título)"
          placeholder="Ej.: Toyota RAV4 Hybrid 2024 · dealer de Miami"
        />

        <div className="space-y-1.5">
          <SectionTitle>Contenedor · los montos son por vehículo</SectionTitle>
          <SegmentedControl
            ariaLabel="Contenedor"
            options={CONTAINER_OPTIONS}
            value={String(state.container)}
            onChange={(v) => {
              const n = Number(v)
              if (isDealerContainer(n)) {
                setContainer(n)
              }
            }}
            size="sm"
          />
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {/* ── Izquierda: tipos de cambio, valor tabla y factor DP ───────── */}
          <div className="flex h-full flex-col">
            <div className="space-y-3">
              {/* Tipos de cambio */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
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

              <XCell
                label="Valor tabla"
                value={state.table_value}
                onChange={(v) => update({ table_value: v })}
                color="green"
                {...policyCellProps}
              />
              {state.table_value === 0 && !policyManual && (
                <p className="-mt-2 text-xs text-(--color-ink-faint)">
                  Sin valor tabla, la póliza sale del precio del dealer.
                </p>
              )}

              <div className="space-y-2">
                <XCell
                  label="Factor DP"
                  value={state.gasoline_dp_factor}
                  onChange={(v) => update({ gasoline_dp_factor: v })}
                  defaultValue={defaults.gasoline_dp_factor}
                  format="raw"
                  inputStep={0.01}
                  defaultSetting={{
                    key: 'quote_gasoline_dp_factor',
                    label: 'Factor DP',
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
            </div>

            <div className="mt-auto hidden pt-3 xl:block">{totalCard}</div>
          </div>

          {/* ── Derecha: lado Estados Unidos (al paralelo) y póliza ───────── */}
          <div className="space-y-3">
            <XCell
              label="Precio del dealer"
              value={state.dealer_price}
              onChange={(v) => update({ dealer_price: v })}
              color="green"
            />

            <XCell
              label="Fee / tax del dealer"
              value={computed.fees}
              onChange={(v) =>
                update({
                  fees_percent:
                    state.dealer_price > 0
                      ? v / state.dealer_price
                      : state.fees_percent,
                })
              }
              defaultValue={state.dealer_price * defaults.fees_percent}
              formulaValue={state.fees_percent}
              onFormulaChange={(v) => update({ fees_percent: v })}
              formulaDefaultValue={defaults.fees_percent}
              formulaHint={`Editar % · ahora: ${(state.fees_percent * 100).toFixed(2)}% del precio (depende del estado)`}
              formulaFormat="pct"
              color="yellow"
              formulaDefaultSetting={{
                key: 'quote_dealer_fees_percent',
                label: 'Fee / tax del dealer',
              }}
              onRevert={() => update({ fees_percent: defaults.fees_percent })}
              onRevertFormula={() =>
                update({ fees_percent: defaults.fees_percent })
              }
            />

            <XCell
              label="Transferencia"
              value={computed.transfer}
              onChange={(v) => {
                const base = state.dealer_price + computed.fees
                update({
                  transfer_percent:
                    base > 0 ? v / base : state.transfer_percent,
                })
              }}
              defaultValue={
                (state.dealer_price + computed.fees) * defaults.transfer_percent
              }
              formulaValue={state.transfer_percent}
              onFormulaChange={(v) => update({ transfer_percent: v })}
              formulaDefaultValue={defaults.transfer_percent}
              formulaHint={`Editar % · ahora: ${(state.transfer_percent * 100).toFixed(2)}% de (precio + fee)`}
              formulaFormat="pct"
              color="yellow"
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <XCell
                label="Grúa"
                value={state.crane}
                onChange={(v) => update({ crane: v })}
                defaultValue={defaults.crane}
                color="yellow"
                defaultSetting={{ key: 'quote_dealer_crane', label: 'Grúa' }}
              />
              <XCell
                label="Transporte"
                value={state.transport}
                onChange={(v) => update({ transport: v })}
                defaultValue={defaults.transport}
                color="yellow"
                onHelp={() => setTransportHelpOpen(true)}
                defaultSetting={{
                  key: transportKey,
                  label: `Transporte · ${state.container} Tn`,
                }}
              />
              <div className="sm:col-span-2">
                <XCell
                  label="Comisión"
                  value={state.commission}
                  onChange={(v) => update({ commission: v })}
                  defaultValue={defaults.commission}
                  color="yellow"
                  defaultSetting={{
                    key: 'quote_dealer_commission',
                    label: 'Comisión',
                  }}
                />
              </div>
              <div className="sm:col-span-2">
                <XCell
                  label="Documentación"
                  value={state.documentation}
                  onChange={(v) => update({ documentation: v })}
                  defaultValue={defaults.documentation}
                  color="yellow"
                  defaultSetting={{
                    key: 'quote_dealer_documentation',
                    label: 'Documentación',
                  }}
                />
              </div>
              <div className="sm:col-span-2 space-y-2">
                <label className="flex cursor-pointer items-center gap-2 select-none">
                  <div className="relative">
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={hybridEnabled}
                      onChange={(e) =>
                        update({
                          hybrid_export_cost: e.target.checked
                            ? defaults.hybrid_export_cost
                            : null,
                        })
                      }
                    />
                    <div
                      className={`h-5 w-9 rounded-full transition-colors ${
                        hybridEnabled
                          ? 'bg-(--color-copper)'
                          : 'bg-(--color-line)'
                      }`}
                    />
                    <div
                      className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        hybridEnabled ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </div>
                  <span className="text-xs text-(--color-ink-soft)">
                    Export híbrido / eléctrico
                  </span>
                </label>

                <XCell
                  label="Export híbrido / eléctrico"
                  value={state.hybrid_export_cost ?? 0}
                  onChange={(v) => update({ hybrid_export_cost: v })}
                  defaultValue={defaults.hybrid_export_cost ?? 0}
                  color="yellow"
                  defaultSetting={{
                    key: hybridKey,
                    label: `Export híbrido / eléctrico · ${state.container} Tn`,
                  }}
                  {...(!hybridEnabled
                    ? {
                        disabledReason:
                          'Activa "Export híbrido / eléctrico" para editar',
                      }
                    : {})}
                />
              </div>
            </div>

            {/* Póliza (al oficial). Por fórmula, editarla pregunta si pasa a
                ser independiente o si se ajusta el valor tabla; manual, se
                edita directo. */}
            <PolicyCell
              value={computed.nationalization_usd}
              manual={policyManual}
              copy={DEALER_POLICY_COPY}
              onMakeManual={(v) => update({ policy_manual_usd: v })}
              onAdjustPurchase={(newTotal) => {
                const newTable = solvePurchaseFromPoliza({
                  newTotal,
                  policyTotal: poliza.computed_policy,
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
                if (newTable !== null) {
                  update({ table_value: newTable })
                }
              }}
              onRecalculate={() => update({ policy_manual_usd: null })}
            />
          </div>
        </div>

        {/* Impuestos */}
        {taxCells}

        {/* Configuración avanzada (debajo de los impuestos) */}
        <AdvancedDealerConfig
          state={state}
          defaults={defaults}
          update={update}
          cif={poliza.computed_cif}
          policyTotal={poliza.computed_policy}
          modified={advancedModified}
          onReset={resetAdvanced}
          policyManual={policyManual}
        />

        <div className="xl:hidden">{totalCard}</div>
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

      <TaxModal
        open={taxHelpOpen && !policyManual}
        onClose={() => setTaxHelpOpen(false)}
        onSelectGa={(v) => update({ ga_percent: v })}
        onSelectIva={(v) => update({ iva_percent: v })}
        onSelectIce={(v) => update({ ice_percent: v })}
      />

      <DealerTransportModal
        open={transportHelpOpen}
        onClose={() => setTransportHelpOpen(false)}
        container={state.container}
        onSelect={(price) => update({ transport: price })}
      />

      <DepreciationModal
        open={depreciationHelpOpen}
        onClose={() => setDepreciationHelpOpen(false)}
        initialScope="usa"
      />
    </div>
  )
}
