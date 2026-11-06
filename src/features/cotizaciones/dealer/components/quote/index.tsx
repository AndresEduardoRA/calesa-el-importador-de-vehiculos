'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import {
  CircleHelp,
  Eye,
  Loader2,
  Lock,
  RefreshCw,
  Save,
  Settings2,
  UserRound,
} from 'lucide-react'
import { cn, fmtUsd } from '@/lib/utils'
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
import { QuoteVehiclePostButton } from '@/features/cotizaciones/components/quote-vehicle-post-button'
import {
  DEALER_POLICY_COPY,
  POLICY_MANUAL_DISABLED_REASON,
  PolicyCell,
} from '@/features/cotizaciones/components/policy-cell'
import { VehicleTypePills } from '@/features/cotizaciones/components/vehicle-type-pills'
import { TableValueMissingNotice } from '@/features/cotizaciones/components/table-value-missing-notice'
import { vehicleTypeRules } from '@/features/cotizaciones/lib/vehicle-type'
import { solvePurchaseFromPoliza } from '@/features/cotizaciones/lib/poliza'
import { DEALER_PRELIMINARY_ONLY } from '@/features/cotizaciones/lib/quote-validation'
import { resolveDepreciationTable } from '@/features/cotizaciones/depreciation'
import { unavailableLinkedVehicleLabel } from '@/features/cotizaciones/lib/linked-vehicle-placeholder'
import { dealerTypeOfferLabel } from '@/features/cotizaciones/dealer/lib/dealer-vehicle-selection'
import {
  quoteExchangeLabels,
  rateForMode,
} from '@/features/configuracion/lib/quote-settings'
import type { DealerFormulaParams } from '@/features/configuracion/lib/quote-formula'
import {
  DEALER_CONTAINERS,
  isDealerContainer,
  type DealerContainer,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import {
  CardTemplateUnavailable,
  QuoteCard,
} from '@/features/cotizaciones/components/quote-card-template'
import { usePublishedCardTemplate } from '@/features/cotizaciones/hooks/use-resolved-card-template'
import type { CardContext } from '@/features/share/quote-card-definition'
import { useDealerQuote } from '@/features/cotizaciones/dealer/hooks/use-dealer-quote'
import { AdvancedDealerConfig } from '@/features/cotizaciones/dealer/components/quote/advanced-dealer-config'
import {
  DealerTotalCard,
  dealerContainerVehiclesLabel,
} from '@/features/cotizaciones/dealer/components/quote/dealer-total-card'
import { DealerTransportModal } from '@/features/cotizaciones/dealer/components/quote/transport-modal'
import { DealerCatalogTab } from '@/features/cotizaciones/dealer/components/quote/catalog-tab'
import { DealerVehicleModal } from '@/features/catalogo/components/dealer-vehicle-modal'
import { fmtDealerPriceDate } from '@/features/catalogo/lib/dealer-vehicle-draft'
import {
  DEALER_PRICE_CONDITION_LABEL,
  dealerHasBothPrices,
  dealerPriceOptions,
  isDealerPriceCondition,
} from '@/features/catalogo/lib/dealer-prices'
import { fetchDealerVehicleDetail } from '@/features/catalogo/queries/dealer-vehicles.client'
import type { DealerVehicleDetail } from '@/features/catalogo/types'
import type { AppSettings } from '@/types/database'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { DealerPrefill } from '@/features/cotizaciones/dealer/types'

// API pública de la carpeta: el cotizador + su prefill.
export type { DealerPrefill }

/** Motivo de lo que USA → Chile apaga (como en el cotizador USA): no se nacionaliza. */
const USA_CHILE_DISABLED_REASON = 'No aplica para USA → Chile'

const CONTAINER_OPTIONS = DEALER_CONTAINERS.map((c) => ({
  value: String(c),
  label: dealerContainerVehiclesLabel(c),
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
 * compra directo a un dealer en EE. UU. Sin vehículo de inventario y sólo
 * preventa: cuando se compra, se crea el vehículo USA y la final se cotiza ahí.
 * Lo identifica el título, que se elige de una ficha del catálogo dealer (el botón
 * de arriba abre el drawer: elegir pisa título y «Precio del dealer», vincula la
 * ficha y propone su tipo) o se escribe a mano, dentro del mismo drawer.
 *
 * Misma estructura que el cotizador USA en desktop (dos columnas, impuestos a
 * todo el ancho y «avanzado» debajo): a la izquierda tipos de cambio, valor
 * tabla y factor DP; a la derecha el lado Estados Unidos (al PARALELO, con
 * transporte y export híbrido según el contenedor) y la póliza (al cambio
 * OFICIAL, con el motor de póliza de USA o un monto manual). Los ⚙ de este
 * cotizador escriben en la serie de fórmula `dealer`, nunca en la de USA.
 *
 * Es el cotizador de la PAREJA 20/40 pies (docs/dealer-pareja.md §3): sin selector
 * de contenedor, con las dos versiones a la vez —una celda de transporte y una de
 * export por contenedor, y dos totales— y un solo tipo de vehículo. Una
 * dealer SUELTA anterior a la pareja se edita en el modo de siempre, con su
 * selector (`state.container !== null`).
 *
 * El tipo de vehículo se elige con las mismas pills que USA (Moto · Auto Gasolina ·
 * USA → Chile · Híbrido / Eléctrico, arriba de «Grúa») y decide documentación,
 * export híbrido, tabla DP, póliza e impuestos (`effectiveDealerInputs`).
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
  canManageDealerCatalog = false,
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
  /** Dueño y admin (por rol, según la perspectiva): crean y editan fichas desde el drawer. */
  canManageDealerCatalog?: boolean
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
    setVehicleType,
    selectedVehicle,
    linkedVehicleHidden,
    linkedVehicleFailed,
    priceSuggested,
    typeOffer,
    tableValueMissingFromChile,
    selectDealerVehicle,
    unlinkDealerVehicle,
    setDealerPriceCondition,
    applyTypeOffer,
    dismissTypeOffer,
    setDealerPrice,
    refreshSelectedVehicle,
    containerDefaults,
    computed,
    computedByContainer,
    cardContextOf,
    logoBase64,
    selectedLead,
    setSelectedLead,
    saving,
    saveError,
    conflict,
    reload,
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
    depreciation,
  })

  // Plantilla publicada de dealer, para la vista previa de una cotización que
  // todavía no existe — ver `usePublishedCardTemplate`.
  const previewCardTemplate = usePublishedCardTemplate('dealer')
  const [showPreview, setShowPreview] = useState(false)

  const [clientOpen, setClientOpen] = useState(false)
  const [catalogOpen, setCatalogOpen] = useState(false)
  // «nuevo» / «usado»: qué precio de la ficha se usó (D5), para los rótulos.
  const conditionWord = state.dealer_price_condition
    ? DEALER_PRICE_CONDITION_LABEL[state.dealer_price_condition].toLowerCase()
    : null
  // El modal de alta y edición de fichas (dueño y admin), sobre el drawer.
  const [vehicleModal, setVehicleModal] = useState<{
    open: boolean
    detail: DealerVehicleDetail | null
  }>({ open: false, detail: null })
  const [catalogRefreshToken, setCatalogRefreshToken] = useState(0)

  /** El ✎ de la ficha vinculada: la lee entera (con todas sus fotos) y abre el editor. */
  async function editSelectedVehicle() {
    if (!selectedVehicle) {
      return
    }
    try {
      const detail = await fetchDealerVehicleDetail(selectedVehicle.id)
      if (!detail) {
        toast.error('Esa ficha ya no existe.')
        return
      }
      setVehicleModal({ open: true, detail })
    } catch {
      toast.error('No se pudo abrir la ficha para editarla.')
    }
  }
  const [taxHelpOpen, setTaxHelpOpen] = useState(false)
  const [transportHelpOpen, setTransportHelpOpen] = useState(false)
  const [depreciationHelpOpen, setDepreciationHelpOpen] = useState(false)

  const blueFieldWord = rateForMode(
    effExchangeMode,
    { official: state.official_dollar, parallel: state.blue_dollar },
    exchangeLabels,
  ).parallelFieldLabel.toLowerCase()

  const rules = vehicleTypeRules(state.vehicle_type)
  // Póliza fijada a mano, o USA → Chile (que no nacionaliza): lo que sólo la
  // alimenta queda visible pero deshabilitado, con su motivo. Lo que manda es el
  // motor (`computed.policy_manual`): con USA → Chile la manual no cuenta, y el
  // motivo de USA → Chile gana al de la póliza manual.
  const policyManual = computed.policy_manual
  const policyDisabledReason = rules.isUsaChile
    ? USA_CHILE_DISABLED_REASON
    : policyManual
      ? POLICY_MANUAL_DISABLED_REASON
      : undefined
  const policyBlocked = policyDisabledReason !== undefined
  const policyCellProps = policyBlocked
    ? { disabledReason: policyDisabledReason }
    : {}
  const { poliza } = computed
  const taxBaseAfterGa = poliza.computed_cif + poliza.computed_tax_ga
  // Las pills de depreciación de USA: la tabla de motos con Moto, la de autos con el resto.
  const dpTable = resolveDepreciationTable(
    depreciation,
    rules.isMoto ? 'usa_moto' : 'usa',
    'usa',
  )

  // `null` = la pareja (las dos versiones); un valor = una dealer suelta que se edita con su selector.
  const looseContainer = state.container
  const isPair = looseContainer === null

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
  // Los dos totales de la pareja, lado a lado y apilados en el teléfono: son lo
  // que el asesor compara (§3.2).
  const pairTotals = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {DEALER_CONTAINERS.map((c) => (
        <DealerTotalCard
          key={c}
          container={c}
          computed={computedByContainer[c]}
          exchangeMode={effExchangeMode}
          showBob={effShowBob}
        />
      ))}
    </div>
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
        {/* El botón en el lugar del título: abre el drawer con el catálogo dealer
            (elegir, crear, desvincular) y, adentro, el título libre de siempre. */}
        <QuoteVehiclePostButton
          title={state.title}
          vehicleName={
            selectedVehicle
              ? selectedVehicle.title !== state.title.trim()
                ? selectedVehicle.title
                : undefined
              : linkedVehicleHidden
                ? unavailableLinkedVehicleLabel(false)
                : linkedVehicleFailed
                  ? 'No se pudo leer la ficha vinculada'
                  : undefined
          }
          imageUrl={selectedVehicle?.cover_url}
          tag={
            selectedVehicle && !selectedVehicle.is_active
              ? 'Archivada'
              : undefined
          }
          placeholder="Selecciona del catálogo dealer"
          onClick={() => setCatalogOpen(true)}
        />

        {looseContainer === null ? (
          <div className="space-y-1.5" data-testid="dealer-pair-heading">
            <SectionTitle>
              Dos versiones: 20 pies (1 vehículo) y 40 pies (2 vehículos) · los
              montos son por vehículo
            </SectionTitle>
          </div>
        ) : (
          <div className="space-y-1.5">
            <SectionTitle>
              Contenedor · los montos son por vehículo
            </SectionTitle>
            <SegmentedControl
              ariaLabel="Contenedor"
              options={CONTAINER_OPTIONS}
              value={String(looseContainer)}
              onChange={(v) => {
                const n = Number(v)
                if (isDealerContainer(n)) {
                  setContainer(n)
                }
              }}
              size="sm"
            />
          </div>
        )}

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
              {state.table_value === 0 &&
                !policyBlocked &&
                (tableValueMissingFromChile ? (
                  <TableValueMissingNotice base="el precio del dealer" />
                ) : (
                  <p className="-mt-2 text-xs text-(--color-ink-faint)">
                    Sin valor tabla, la póliza sale del precio del dealer.
                  </p>
                ))}

              <div className="space-y-2">
                <XCell
                  label={rules.isMoto ? 'Factor DP moto' : 'Factor DP'}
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
                        disabled={policyBlocked}
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-[11px] transition-colors',
                          policyBlocked && 'cursor-not-allowed opacity-45',
                          state.gasoline_dp_factor === factor
                            ? 'border-(--color-copper) bg-(--color-copper)/10 text-(--color-copper)'
                            : 'border-(--color-line) text-(--color-ink-faint)',
                          !policyBlocked && 'hover:border-(--color-copper)/50',
                        )}
                        title={policyDisabledReason ?? `Factor ${factor}`}
                      >
                        {year}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {!isPair && (
              <div className="mt-auto hidden pt-3 xl:block">{totalCard}</div>
            )}
          </div>

          {/* ── Derecha: lado Estados Unidos (al paralelo) y póliza ───────── */}
          <div className="space-y-3">
            <XCell
              label="Precio del dealer"
              value={state.dealer_price}
              onChange={setDealerPrice}
              color="green"
              suggested={priceSuggested}
              suggestedHint={
                selectedVehicle?.dealer_price_at
                  ? `Sugerido por la ficha vinculada${conditionWord ? ` (precio ${conditionWord})` : ''}, al ${fmtDealerPriceDate(selectedVehicle.dealer_price_at)} — se puede cambiar`
                  : 'Sugerido por la ficha vinculada — se puede cambiar'
              }
            />
            {/* Con los dos precios en la ficha vinculada, la condición se elige (y se ve)
                acá: cambiarla pisa el precio con el de la ficha. Sin eso, sólo se dice
                cuál se usó; una cotización anterior no dice nada (D5). */}
            {selectedVehicle && dealerHasBothPrices(selectedVehicle) ? (
              <div data-testid="dealer-price-condition" className="-mt-1">
                <SegmentedControl
                  ariaLabel="Precio de la ficha"
                  size="sm"
                  value={state.dealer_price_condition ?? ''}
                  onChange={(c) => {
                    if (isDealerPriceCondition(c)) {
                      setDealerPriceCondition(c)
                    }
                  }}
                  options={dealerPriceOptions(selectedVehicle).map((o) => ({
                    value: o.condition,
                    label: `${DEALER_PRICE_CONDITION_LABEL[o.condition]} · ${fmtUsd(o.price)}`,
                  }))}
                />
              </div>
            ) : (
              state.dealer_price_condition && (
                <p
                  data-testid="dealer-price-condition"
                  className="-mt-2 text-xs text-(--color-ink-soft)"
                >
                  Precio {conditionWord} de la ficha
                </p>
              )
            )}
            {priceSuggested && selectedVehicle?.dealer_price_at && (
              <p
                data-testid="dealer-price-suggested"
                className="-mt-2 text-xs text-(--color-ink-faint)"
              >
                Sugerido por la ficha
                {conditionWord ? ` (${conditionWord})` : ''} · al{' '}
                {fmtDealerPriceDate(selectedVehicle.dealer_price_at)}
              </p>
            )}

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

            {/* Tipo de vehículo, debajo de la transferencia y arriba de «Grúa»
                como en USA: decide documentación, export, factor DP, póliza e
                impuestos. */}
            <VehicleTypePills
              value={state.vehicle_type}
              onChange={setVehicleType}
            />
            {/* Editando una guardada, el tipo de la ficha no se aplica solo: repondría
                documentación y export de una cotización que un cliente ya vio. */}
            {typeOffer !== null && (
              <div
                role="status"
                data-testid="dealer-type-offer"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-(--color-copper)/40 bg-(--color-copper)/5 px-3 py-2 text-sm"
              >
                <span>
                  La ficha es {dealerTypeOfferLabel(typeOffer)}; esta cotización
                  está como {dealerTypeOfferLabel(state.vehicle_type)}.
                </span>
                <span className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={applyTypeOffer}
                    className="btn btn-copper btn-sm"
                  >
                    Aplicar {dealerTypeOfferLabel(typeOffer)}
                  </button>
                  <button
                    type="button"
                    onClick={dismissTypeOffer}
                    className="btn btn-ghost btn-sm"
                  >
                    Dejarlo así
                  </button>
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* En la pareja, Grúa va sola y a todo el ancho: el transporte (dos
                  celdas) ocupa la fila de abajo. */}
              <div className={cn(isPair && 'sm:col-span-2')}>
                <XCell
                  label="Grúa"
                  value={state.crane}
                  onChange={(v) => update({ crane: v })}
                  defaultValue={defaults.crane}
                  color="yellow"
                  defaultSetting={{ key: 'quote_dealer_crane', label: 'Grúa' }}
                />
              </div>
              {looseContainer !== null && (
                <XCell
                  label="Transporte"
                  value={
                    looseContainer === 20
                      ? state.transport_20
                      : state.transport_40
                  }
                  onChange={(v) =>
                    update(
                      looseContainer === 20
                        ? { transport_20: v }
                        : { transport_40: v },
                    )
                  }
                  defaultValue={containerDefaults[looseContainer].transport}
                  color="yellow"
                  onHelp={() => setTransportHelpOpen(true)}
                  defaultSetting={{
                    key: `quote_dealer_transport_${looseContainer}`,
                    label: `Transporte · ${looseContainer} pies`,
                  }}
                />
              )}
              {/* Transporte de la pareja: una celda por contenedor y UNA sola
                  ayuda (la tabla de destinos llena las dos). Editar a mano
                  cualquiera borra el destino (`update` en el hook). */}
              {isPair && (
                <div
                  className="space-y-2 sm:col-span-2"
                  data-testid="dealer-pair-transport"
                >
                  {/* En la mitad de columna de `xl` no caben dos celdas con su rótulo
                      completo («Transporte · …» no distingue el 20 del 40): se apilan,
                      y vuelven a ir lado a lado cuando la columna vuelve a ser ancha. */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                    {DEALER_CONTAINERS.map((c) => (
                      <XCell
                        key={c}
                        label={`Transporte · ${c} pies`}
                        value={
                          c === 20 ? state.transport_20 : state.transport_40
                        }
                        onChange={(v) =>
                          update(
                            c === 20
                              ? { transport_20: v }
                              : { transport_40: v },
                          )
                        }
                        defaultValue={containerDefaults[c].transport}
                        color="yellow"
                        defaultSetting={{
                          key: `quote_dealer_transport_${c}`,
                          label: `Transporte · ${c} pies`,
                        }}
                      />
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p
                      className="text-xs text-(--color-ink-soft)"
                      data-testid="dealer-destination"
                    >
                      {state.destination ? (
                        <>
                          Destino: <strong>{state.destination}</strong>
                        </>
                      ) : (
                        <span className="text-(--color-ink-faint)">
                          Sin destino elegido
                        </span>
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => setTransportHelpOpen(true)}
                      title="Ver tabla de referencia"
                      className="inline-flex items-center gap-1 text-xs text-(--color-ink-faint) transition-colors hover:text-(--color-copper)"
                    >
                      <CircleHelp size={13} /> Elegir destino
                    </button>
                  </div>
                </div>
              )}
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
                  {...(!rules.hasDocumentation
                    ? {
                        disabledReason:
                          'Solo para vehículos Auto Gasolina o Híbrido / Eléctrico',
                      }
                    : {})}
                />
              </div>
              <div className="sm:col-span-2 space-y-2">
                {/* El export híbrido lo decide el tipo de vehículo (§5): una celda
                    por contenedor, editable sólo con Híbrido / Eléctrico. */}
                <div
                  className={cn(
                    'grid grid-cols-1 gap-3',
                    isPair && 'sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2',
                  )}
                >
                  {(isPair ? DEALER_CONTAINERS : [looseContainer]).map(
                    (c: DealerContainer) => (
                      <XCell
                        key={c}
                        label={
                          isPair
                            ? `Export híbrido · ${c} pies`
                            : 'Export híbrido / eléctrico'
                        }
                        value={
                          (c === 20
                            ? state.hybrid_export_20
                            : state.hybrid_export_40) ?? 0
                        }
                        onChange={(v) =>
                          update(
                            c === 20
                              ? { hybrid_export_20: v }
                              : { hybrid_export_40: v },
                          )
                        }
                        defaultValue={containerDefaults[c].hybrid_export_cost}
                        color="yellow"
                        defaultSetting={{
                          key: `quote_dealer_hybrid_export_${c}`,
                          label: `Export híbrido / eléctrico · ${c} pies`,
                        }}
                        {...(!rules.hasHybridExport
                          ? {
                              disabledReason:
                                'Elige "Híbrido / Eléctrico" para editar',
                            }
                          : {})}
                      />
                    ),
                  )}
                </div>
              </div>
            </div>

            {/* Póliza (al oficial). Por fórmula, editarla pregunta si pasa a
                ser independiente o si se ajusta el valor tabla; manual, se
                edita directo. */}
            <PolicyCell
              value={computed.nationalization_usd}
              manual={policyManual}
              copy={DEALER_POLICY_COPY}
              disabledReason={
                rules.isUsaChile ? USA_CHILE_DISABLED_REASON : undefined
              }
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

        {/* Los dos totales de la pareja, a la vista junto a lo que los mueve. */}
        {isPair && pairTotals}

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
          disabledReason={policyDisabledReason}
        />

        {!isPair && <div className="xl:hidden">{totalCard}</div>}
      </div>

      {/* Guardar */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || conflict}
          className="btn btn-copper w-full gap-1.5 py-3"
        >
          {saving ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Save size={15} />
          )}
          {editQuoteId ? 'Guardar cambios' : 'Guardar cotización'}
        </button>
        {conflict ? (
          // Alguien guardó la pareja mientras se editaba (PT409): lo que se ve
          // ya no es lo que hay, y guardar de nuevo pisaría lo del otro.
          <div
            role="alert"
            className="space-y-2 rounded border border-(--color-line) bg-(--color-surface-2) p-3 text-sm"
          >
            <p className="m-0 text-(--color-rust-ink)">{saveError}</p>
            <button
              type="button"
              onClick={reload}
              className="btn btn-copper btn-sm gap-1.5"
            >
              <RefreshCw size={14} /> Recargar
            </button>
          </div>
        ) : (
          saveError && (
            <p className="text-sm text-(--color-rust)">{saveError}</p>
          )
        )}
      </div>

      <Modal
        open={showPreview}
        onClose={() => setShowPreview(false)}
        title="Vista previa"
        size="xl"
      >
        <div className="space-y-4 overflow-x-auto">
          {previewCardTemplate ? (
            // La pareja muestra las dos tarjetas (una por contenedor), la suelta la suya.
            (looseContainer === null
              ? DEALER_CONTAINERS
              : [looseContainer]
            ).map((c) => (
              <QuoteCard
                key={c}
                definition={previewCardTemplate}
                context={cardContextOf(c) as unknown as CardContext}
                logoUrl={logoBase64}
              />
            ))
          ) : (
            <CardTemplateUnavailable />
          )}
        </div>
      </Modal>

      <Drawer
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        title="Catálogo dealer"
        size="lg"
      >
        <DealerCatalogTab
          title={state.title}
          onTitleChange={(t) => update({ title: t })}
          selectedVehicle={selectedVehicle}
          linkedVehicleHidden={linkedVehicleHidden}
          linkedVehicleFailed={linkedVehicleFailed}
          onSelect={selectDealerVehicle}
          onUnlink={unlinkDealerVehicle}
          canManageCatalog={canManageDealerCatalog}
          refreshToken={catalogRefreshToken}
          onCreate={() => setVehicleModal({ open: true, detail: null })}
          onEditSelected={() => void editSelectedVehicle()}
        />
      </Drawer>

      {/* Alta y edición de fichas (dueño y admin): una ficha nueva NO se elige sola
          (aparece arriba de la lista y se elige con un clic); una editada refresca
          el botón sin tocar el título ni el precio de la cotización (§4.6). */}
      {canManageDealerCatalog && vehicleModal.open && (
        <DealerVehicleModal
          key={vehicleModal.detail?.vehicle.id ?? 'new'}
          detail={vehicleModal.detail}
          onClose={() => setVehicleModal({ open: false, detail: null })}
          onSaved={(id) => {
            setCatalogRefreshToken((t) => t + 1)
            refreshSelectedVehicle(id)
          }}
        />
      )}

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
        open={taxHelpOpen && !policyBlocked}
        onClose={() => setTaxHelpOpen(false)}
        onSelectGa={(v) => update({ ga_percent: v })}
        onSelectIva={(v) => update({ iva_percent: v })}
        onSelectIce={(v) => update({ ice_percent: v })}
      />

      <DealerTransportModal
        open={transportHelpOpen}
        onClose={() => setTransportHelpOpen(false)}
        selection={
          looseContainer === null
            ? {
                mode: 'pair',
                // Llena las dos celdas y guarda el destino en un solo cambio
                // (con `destination` en el cambio, `update` no lo borra).
                onSelect: ({ destination, price_20, price_40 }) =>
                  update({
                    transport_20: price_20,
                    transport_40: price_40,
                    destination,
                  }),
              }
            : {
                mode: 'container',
                container: looseContainer,
                onSelect: (price) =>
                  update(
                    looseContainer === 20
                      ? { transport_20: price }
                      : { transport_40: price },
                  ),
              }
        }
      />

      <DepreciationModal
        open={depreciationHelpOpen}
        onClose={() => setDepreciationHelpOpen(false)}
        initialScope={rules.isMoto ? 'usa_moto' : 'usa'}
      />
    </div>
  )
}
