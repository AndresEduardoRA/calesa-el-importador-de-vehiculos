'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Building2,
  Eye,
  Loader2,
  Receipt,
  Save,
  Settings2,
  UserRound,
} from 'lucide-react'
import {
  computeQuote,
  type QuoteComputed,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import type { QuoteBuildParams } from '@/features/cotizaciones/usa/lib/build-quote-usa-export-data'
import { buildUsaCardContext } from '@/features/cotizaciones/lib/card-context/usa'
import {
  CardTemplateUnavailable,
  QuoteCard,
} from '@/features/cotizaciones/components/quote-card-template'
import { usePublishedCardTemplate } from '@/features/cotizaciones/hooks/use-resolved-card-template'
import type { CardContext } from '@/features/share/quote-card-definition'
import { useLive } from '@/features/live/components/live-provider'
import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'
import { getDeliveredQuoteForVehicle } from '@/features/cotizaciones/usa/actions/quotes'
import { fetchQuoteDetailById } from '@/features/cotizaciones/queries/quote-detail.client'
import { fetchVehicleQuoteLinkHistory } from '@/features/cotizaciones/queries/vehicle-quote-link-history.client'
import {
  excludeQuote,
  isDeliveredQuoteEntry,
} from '@/features/cotizaciones/usa/utils/vehicle-quote-status'
import { initState, makeDefaults, toQuoteInputs } from '../../utils'
import { buildWizardPrefillFromParams } from '../../utils/prefill'
import type {
  PendingAttachment,
  VehicleType,
  WizardPrefill,
  WizardState,
} from '../../types'

import type { AppSettings, Vehicle } from '@/types/database'
import {
  quoteRates,
  type UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'
import {
  quoteExchangeLabels,
  rateForMode,
} from '@/features/configuracion/lib/quote-settings'

import {
  useAdvancedConfig,
  useQuoteSave,
  useVehicleSearch,
} from '../../../hooks/use-quote-wizard'
import { VehicleTab } from './vehicle-section/vehicle-tab'
import { QuoteTotalCard } from './quote-total-card'
import { AdvancedConfigSection } from './advanced-config-section'
import { InvoiceTab, isInvoiceComplete } from './invoice-tab'
import { QuoteModals } from './quote-modals'
import { XCell } from '../../../components/x-cell'
import {
  QuoteConfigHeader,
  type ImportSource,
} from '@/features/cotizaciones/components/quote-config-header'
import { QuoteSectionButton } from '@/features/cotizaciones/components/quote-section-button'
import { OfficeVehiclePicker } from '@/features/cotizaciones/components/office-vehicle-picker'
import { QuoteClientTab } from '@/features/cotizaciones/components/quote-client-tab'
import { QuoteVehiclePostButton } from '@/features/cotizaciones/components/quote-vehicle-post-button'
import { mapFactorAcrossTables } from '@/features/cotizaciones/depreciation'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { solvePurchaseFromPoliza } from '@/features/cotizaciones/lib/poliza'

import { QuoteQuickDrawerBody } from '@/features/cotizaciones/components/quote-quick-drawer'
import type {
  ExchangeMode,
  QuoteDetail,
  SelectedLead,
} from '@/features/cotizaciones/types'
import type { WizardUpdate } from '@/features/cotizaciones/usa/types'
import { Drawer } from '@/components/ui/drawer'

function buildWizardPreviewParams(
  state: WizardState,
  computed: QuoteComputed,
  asesor: string,
  exchangeMode: ExchangeMode,
  showBob: boolean,
): QuoteBuildParams {
  return {
    quoteId: 'preview',
    date: new Date().toLocaleDateString('es-BO', {
      timeZone: 'America/La_Paz',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    exchangeMode,
    showBob,
    vehicleType: state.vehicleType ?? undefined,
    kind: state.kind,
    title: (state.title || state.linkedVehicle?.name)?.toUpperCase() ?? '‎',
    asesor,
    auction: state.auction,
    transfer_percent: state.transfer_percent,
    crane: state.crane,
    hybrid_export_cost: state.hybrid_export_cost,
    transport: state.transport,
    commission: state.commission,
    documentation: state.documentation,
    special_usa_account_enabled: state.special_usa_account_enabled,
    special_usa_account: state.special_usa_account,
    blue_dollar: state.blue_dollar,
    official_dollar: state.official_dollar,
    customs_dollar: state.customs_dollar,
    computed_fees: computed.computed_fees,
    computed_transfer_usa: computed.computed_transfer_usa,
    computed_policy: computed.computed_policy,
    computed_tax_ga: computed.computed_tax_ga,
    computed_tax_ice: computed.computed_tax_ice,
    computed_tax_iva: computed.computed_tax_iva,
    computed_total_usd_blue: computed.computed_total_usd_blue,
    computed_total_usd: computed.computed_total_usd,
    computed_total_bob: computed.computed_total_bob,
    garantiaValue: computed.computed_participation_guarantee,
    showParticipationGuarantee: state.showParticipationGuarantee,
  }
}

export function UsaQuote({
  settings,
  formula,
  formulaVersionId,
  vehicles: _vehicles,
  prefill,
  asesor = '—',
  currentUserId,
  currentUserRole,
  source,
  onSourceChange,
  exchangeMode,
  onExchangeModeChange,
  showBob,
  onShowBobChange,
  editQuoteId,
  autoOpenVehicleCreate,
}: {
  settings: AppSettings
  /** Params de la versión con la que se cotiza (publicada, o la de la cotización al editar). */
  formula: UsaFormulaParams
  /** Id que se persiste en `quotes.formula_version_id`; `null` = anterior al versionado. */
  formulaVersionId: string | null
  vehicles: Pick<Vehicle, 'id' | 'name' | 'lot'>[]
  prefill?: WizardPrefill | undefined
  asesor?: string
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
  /** Deep-link desde `/vehiculos?origen=usa`: abre el drawer "Vehículo" y, dentro, el alta manual. */
  autoOpenVehicleCreate?: boolean | undefined
}) {
  const rates = useMemo(() => quoteRates(settings), [settings])
  const exchangeLabels = useMemo(
    () => quoteExchangeLabels(settings),
    [settings],
  )
  const defaults = useMemo(() => makeDefaults(formula, rates), [formula, rates])
  const live = useLive()
  // Las tablas de depreciación llegan por contexto, no por props: son un dato
  // global del cotizador, igual que `settings`.
  const { depreciation, canEdit } = useQuoteDefaults()

  // En live: cotización siempre en paralelo (blue) y sin bolivianos.
  const effExchangeMode: ExchangeMode = live ? 'blue' : exchangeMode
  const effShowBob = live ? false : showBob
  // Nombre del campo "paralelo" bajo este modo — sólo 'unified' lo relabela
  // ("Unificado"), ver `rateForMode`.
  const blueFieldWord = rateForMode(
    effExchangeMode,
    {
      official: rates.official_dollar,
      parallel: rates.blue_dollar,
      customs: rates.customs_dollar,
    },
    exchangeLabels,
  ).parallelFieldLabel.toLowerCase()

  const [state, setState] = useState<WizardState>(() => ({
    ...initState(formula, rates),
    ...prefill?.state,
  }))

  const update = useCallback<WizardUpdate>(
    (updates) => setState((prev) => ({ ...prev, ...updates })),
    [],
  )

  const [selectedLead, setSelectedLead] = useState<SelectedLead>(
    prefill?.lead ?? null,
  )
  const handleLeadChange = useCallback(
    (lead: SelectedLead) => {
      setSelectedLead(lead)
      update({ leadId: lead?.id ?? '' })
    },
    [update],
  )

  // Adjuntos elegidos pero aún sin subir: viven fuera de `WizardState` (no son
  // datos de la cotización) y se suben al guardar, ya con id.
  const [pendingAttachments, setPendingAttachments] = useState<
    PendingAttachment[]
  >([])
  const addPendingAttachment = useCallback(
    (file: File, kind: PendingAttachment['kind']) =>
      setPendingAttachments((prev) => [
        ...prev,
        { id: crypto.randomUUID(), file, kind },
      ]),
    [],
  )
  const removePendingAttachment = useCallback(
    (id: string) =>
      setPendingAttachments((prev) => prev.filter((a) => a.id !== id)),
    [],
  )

  const computed = useMemo(() => computeQuote(toQuoteInputs(state)), [state])

  // ── Flags derivados ────────────────────────────────────────────────────
  const showDoc = state.vehicleType === 'auto' || state.vehicleType === 'hybrid'
  const showHybrid = state.vehicleType === 'hybrid'
  const showPolicy = state.vehicleType !== 'usa_chile'
  const isUsaChile = state.vehicleType === 'usa_chile'

  // ── Hooks de funcionalidad ──────────────────────────────────────────────
  const vehicle = useVehicleSearch({
    state,
    update,
    autoOpenManual: autoOpenVehicleCreate,
  })
  const { saving, saveError, handleSave } = useQuoteSave(
    state,
    {
      exchangeMode: effExchangeMode,
      showBob: effShowBob,
      formulaVersionId,
    },
    pendingAttachments,
    editQuoteId,
  )
  const { advancedModified, resetAdvanced } = useAdvancedConfig({
    state,
    defaults,
    update,
    showPolicy,
  })

  // Plantilla publicada de USA, para la vista previa de una cotización que
  // todavía no existe — ver `usePublishedCardTemplate`.
  const previewCardTemplate = usePublishedCardTemplate('usa')

  // ── Visibilidad de modales de ayuda ─────────────────────────────────────
  const [logoBase64, setLogoBase64] = useState<string | null>(null)
  useEffect(() => {
    fetch('/img/logo-text.png')
      .then((r) => r.blob())
      .then((blob) => {
        const reader = new FileReader()
        reader.onloadend = () => setLogoBase64(reader.result as string)
        reader.readAsDataURL(blob)
      })
  }, [])

  const [showTransportModal, setShowTransportModal] = useState(false)
  const [showFobModal, setShowFobModal] = useState(false)
  const [showTaxModal, setShowTaxModal] = useState(false)
  const [showDepreciationModal, setShowDepreciationModal] = useState(false)
  const [showPreview, setShowPreview] = useState(false)

  // ── Modales de datos (vehículo / cliente / invoice) ─────────────────────
  const [vehicleModalOpen, setVehicleModalOpen] = useState(
    () => !!autoOpenVehicleCreate,
  )
  const [clientModalOpen, setClientModalOpen] = useState(false)
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false)
  const [officeModalOpen, setOfficeModalOpen] = useState(false)

  // ── Cotización entregada previa del vehículo vinculado ──────────────────
  const linkedVehicleId = state.linkedVehicle?.id
  const [deliveredQuote, setDeliveredQuote] = useState<QuoteDetail | null>(null)
  useEffect(() => {
    let active = true
    ;(async () => {
      const q = linkedVehicleId
        ? await getDeliveredQuoteForVehicle(linkedVehicleId)
        : null
      if (active) {
        setDeliveredQuote(q)
      }
    })()
    return () => {
      active = false
    }
  }, [linkedVehicleId])
  const deliveredAuthor =
    deliveredQuote?.creator?.full_name ?? deliveredQuote?.creator?.handle ?? '—'

  // ── Historial de cotizaciones del vehículo vinculado (cualquier asesor,
  // preventa o final, visibles por RLS) — "cotizado", no solo "entregada". La
  // que se está editando no cuenta contra sí misma (`excludeQuote`). Un error
  // de lectura no bloquea el wizard: se degrada a "sin historial", en
  // silencio.
  const [quoteHistoryRaw, setQuoteHistoryRaw] = useState<
    Awaited<ReturnType<typeof fetchVehicleQuoteLinkHistory>>
  >([])
  useEffect(() => {
    let active = true
    ;(async () => {
      const items = linkedVehicleId
        ? await fetchVehicleQuoteLinkHistory({
            id: linkedVehicleId,
            column: 'vehicle_id',
          }).catch(() => [])
        : []
      if (active) {
        setQuoteHistoryRaw(items)
      }
    })()
    return () => {
      active = false
    }
  }, [linkedVehicleId])
  const quoteHistory = useMemo(
    () => excludeQuote(quoteHistoryRaw, editQuoteId),
    [quoteHistoryRaw, editQuoteId],
  )

  // ── Vista previa de una cotización anterior del vehículo vinculado — la
  // entregada (aviso destacado) o cualquier otra del historial. Misma
  // superficie para las dos, sin perder lo cargado en el wizard.
  const [previewQuote, setPreviewQuote] = useState<QuoteDetail | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [showPrevPreview, setShowPrevPreview] = useState(false)
  const previewRequestRef = useRef(0)

  const openPreview = useCallback((quote: QuoteDetail) => {
    previewRequestRef.current += 1
    setPreviewQuote(quote)
    setPreviewLoading(false)
    setShowPrevPreview(true)
  }, [])

  const openPreviewById = useCallback(
    (quoteId: string) => {
      if (deliveredQuote?.id === quoteId) {
        openPreview(deliveredQuote)
        return
      }
      const requestId = (previewRequestRef.current += 1)
      setPreviewQuote(null)
      setPreviewLoading(true)
      setShowPrevPreview(true)
      fetchQuoteDetailById(quoteId)
        .then((q) => {
          if (previewRequestRef.current === requestId) {
            setPreviewLoading(false)
            setPreviewQuote(q)
          }
        })
        .catch(() => {
          if (previewRequestRef.current === requestId) {
            setPreviewLoading(false)
            setPreviewQuote(null)
          }
        })
    },
    [deliveredQuote, openPreview],
  )

  // "Cotizar de nuevo" desde el aviso: autorrellena las celdas en su lugar
  // (sin navegar) y cierra el modal de previsualización.
  const handleRequote = useCallback(
    (params: URLSearchParams) => {
      const pf = buildWizardPrefillFromParams(
        Object.fromEntries(params.entries()),
      )
      if (pf?.state) {
        setState((prev) => ({ ...prev, ...pf.state }))
      }
      if (pf?.lead) {
        handleLeadChange({ id: pf.lead.id, name: pf.lead.name })
      }
      setShowPrevPreview(false)
    },
    [handleLeadChange],
  )

  const sectionProps = { state, update, defaults, computed }

  const dpTable =
    state.vehicleType === 'moto' ? depreciation.usa_moto : depreciation.usa

  const fees = computed.computed_fees
  const transfer = computed.computed_transfer_usa

  function selectVehicleType(key: VehicleType) {
    const nextHasDoc = key === 'auto' || key === 'hybrid'
    const nextHasHybrid = key === 'hybrid'
    const nextIsMoto = key === 'moto'
    const prevIsMoto = state.vehicleType === 'moto'

    let nextDpFactor = state.gasoline_dp_factor
    if (nextIsMoto !== prevIsMoto) {
      // Moto y no-moto son dos tablas distintas para el mismo año: se traslada
      // el factor por año. Sin match se conserva el valor actual — no se pisa
      // lo que el usuario escribió.
      const srcTable = prevIsMoto ? depreciation.usa_moto : depreciation.usa
      const dstTable = nextIsMoto ? depreciation.usa_moto : depreciation.usa
      nextDpFactor =
        mapFactorAcrossTables(srcTable, dstTable, state.gasoline_dp_factor) ??
        state.gasoline_dp_factor
    }

    update({
      vehicleType: key,
      gasoline_dp_factor: nextDpFactor,
      documentation: nextHasDoc ? defaults.documentation : 0,
      hybrid_export_cost: nextHasHybrid ? defaults.hybrid_export_cost : 0,
    })
  }

  const VEHICLE_TYPES: { key: VehicleType; label: string }[] = [
    { key: 'moto', label: 'Moto' },
    { key: 'auto', label: 'Auto Gasolina' },
    { key: 'usa_chile', label: 'USA → Chile' },
    { key: 'hybrid', label: 'Híbrido / Eléctrico' },
  ]

  // IVA e ICE comparten la misma base (CIF + GA).
  const taxBaseAfterGa = computed.computed_cif + computed.computed_tax_ga

  // ── Impuestos GA/IVA/ICE ──────────────────────────────────────────────────
  const taxCells = (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
      <XCell
        label="IVA %"
        value={state.iva_percent}
        onChange={(v) => update({ iva_percent: v })}
        defaultValue={defaults.iva_percent}
        format="pct"
        inputStep={0.001}
        formulaValue={computed.computed_tax_iva}
        onFormulaChange={(v) =>
          update({
            iva_percent:
              taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.iva_percent,
          })
        }
        formulaFormat="usd"
        formulaHint="Editar monto IVA en USD (recalcula el %)"
        onHelp={() => setShowTaxModal(true)}
        defaultSetting={{ key: 'quote_iva_percent', label: 'IVA' }}
      />
      <XCell
        label="GA %"
        value={state.ga_percent}
        onChange={(v) => update({ ga_percent: v })}
        defaultValue={defaults.ga_percent}
        format="pct"
        inputStep={0.001}
        formulaValue={computed.computed_tax_ga}
        onFormulaChange={(v) =>
          update({
            ga_percent:
              computed.computed_cif > 0
                ? v / computed.computed_cif
                : state.ga_percent,
          })
        }
        formulaFormat="usd"
        formulaHint="Editar monto GA en USD (recalcula el %)"
        onHelp={() => setShowTaxModal(true)}
        defaultSetting={{ key: 'quote_ga_percent', label: 'GA' }}
      />
      <XCell
        label="ICE %"
        value={state.ice_percent}
        onChange={(v) => update({ ice_percent: v })}
        defaultValue={defaults.ice_percent}
        format="pct"
        color="green"
        inputStep={0.001}
        formulaValue={computed.computed_tax_ice}
        onFormulaChange={(v) =>
          update({
            ice_percent:
              taxBaseAfterGa > 0 ? v / taxBaseAfterGa : state.ice_percent,
          })
        }
        formulaFormat="usd"
        formulaHint="Editar monto ICE en USD (recalcula el %)"
        onHelp={() => setShowTaxModal(true)}
        defaultSetting={{ key: 'quote_ice_percent', label: 'ICE' }}
      />
    </div>
  )

  // ── Garantía de participación (arriba del total) ─────────────────────────
  const warrantySection = (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-center gap-2 select-none">
        <div className="relative">
          <input
            type="checkbox"
            className="sr-only"
            checked={state.showParticipationGuarantee}
            onChange={(e) =>
              update({ showParticipationGuarantee: e.target.checked })
            }
          />
          <div
            className={`h-5 w-9 rounded-full transition-colors ${
              state.showParticipationGuarantee
                ? 'bg-(--color-copper)'
                : 'bg-(--color-line)'
            }`}
          />
          <div
            className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
              state.showParticipationGuarantee
                ? 'translate-x-4'
                : 'translate-x-0'
            }`}
          />
        </div>
        <span className="text-xs text-(--color-ink-soft)">
          Mostrar garantía de participación
        </span>
      </label>

      <XCell
        label="Garantía de participación"
        value={computed.computed_participation_guarantee}
        onChange={(v) =>
          update({
            participation_guarantee_percent:
              state.auction > 0
                ? v / state.auction
                : state.participation_guarantee_percent,
          })
        }
        defaultValue={state.auction * defaults.participation_guarantee_percent}
        formulaValue={state.participation_guarantee_percent}
        onFormulaChange={(v) => update({ participation_guarantee_percent: v })}
        formulaDefaultValue={defaults.participation_guarantee_percent}
        formulaHint={`Editar % · ahora: ${(state.participation_guarantee_percent * 100).toFixed(2)}% de la subasta`}
        formulaFormat="pct"
        color="yellow"
        formulaDefaultSetting={{
          key: 'quote_participation_guarantee_percent',
          label: 'Garantía de participación',
        }}
        onRevert={() =>
          update({
            participation_guarantee_percent:
              defaults.participation_guarantee_percent,
          })
        }
        onRevertFormula={() =>
          update({
            participation_guarantee_percent:
              defaults.participation_guarantee_percent,
          })
        }
        {...(!state.showParticipationGuarantee
          ? {
              disabledReason:
                'Activa "Mostrar garantía de participación" para editar',
            }
          : {})}
      />
    </div>
  )

  // ── Cuenta especial USA (debajo de remate aproximado) ────────────────────
  const specialAccountSection = (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-center gap-2 select-none">
        <div className="relative">
          <input
            type="checkbox"
            className="sr-only"
            checked={state.special_usa_account_enabled}
            onChange={(e) =>
              update({ special_usa_account_enabled: e.target.checked })
            }
          />
          <div
            className={`h-5 w-9 rounded-full transition-colors ${
              state.special_usa_account_enabled
                ? 'bg-(--color-copper)'
                : 'bg-(--color-line)'
            }`}
          />
          <div
            className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
              state.special_usa_account_enabled
                ? 'translate-x-4'
                : 'translate-x-0'
            }`}
          />
        </div>
        <span className="text-xs text-(--color-ink-soft)">
          Cuenta especial USA
        </span>
      </label>

      <XCell
        label="Cuenta especial USA"
        value={state.special_usa_account}
        onChange={(v) => update({ special_usa_account: v })}
        defaultValue={defaults.special_usa_account}
        color="yellow"
        defaultSetting={{
          key: 'quote_special_usa_account',
          label: 'Cuenta especial USA',
        }}
        {...(!state.special_usa_account_enabled
          ? {
              disabledReason: 'Activa "Cuenta especial USA" para editar',
            }
          : {})}
      />
    </div>
  )

  // ── Tipo de vehículo (debajo de transferencia USA, en pills) ─────────────
  const vehicleTypeSection = (
    <div className="flex flex-wrap gap-2">
      {VEHICLE_TYPES.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          onClick={() => selectVehicleType(key)}
          className={cn(
            'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
            state.vehicleType === key
              ? 'border-(--color-copper) bg-(--color-copper) text-white'
              : 'border-(--color-line) hover:border-(--color-copper)/60 hover:text-(--color-copper)',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )

  // ── Factor DP gasolina — la tabla de ayuda se muestra debajo de la XCell,
  // en pills chicas y con estilo distinto a las de tipo de vehículo. ────────
  const dpSection = (
    <div className="space-y-2">
      <XCell
        label={
          state.vehicleType === 'moto'
            ? 'FACTOR DP GASOLINA MOTO'
            : 'FACTOR DP GASOLINA'
        }
        value={state.gasoline_dp_factor}
        onChange={(v) => update({ gasoline_dp_factor: v })}
        defaultValue={defaults.gasoline_dp_factor}
        format="raw"
        inputStep={0.01}
        defaultSetting={{
          key: 'quote_gasoline_dp_factor',
          label: 'Factor DP gasolina',
        }}
        {...(isUsaChile
          ? { disabledReason: 'No aplica para USA → Chile' }
          : {})}
      />
      {(canEdit || dpTable.length > 0) && (
        <div className="flex flex-wrap items-center gap-1">
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowDepreciationModal(true)}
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
              className={cn(
                'rounded-full border px-2 py-0.5 text-[11px] transition-colors',
                state.gasoline_dp_factor === factor
                  ? 'border-(--color-copper) bg-(--color-copper)/10 text-(--color-copper)'
                  : 'border-(--color-line) text-(--color-ink-faint) hover:border-(--color-copper)/50',
              )}
              title={`Factor ${factor}`}
            >
              {year}
            </button>
          ))}
        </div>
      )}
    </div>
  )

  // ── Accesos a datos: cliente, invoice, vista previa (fila secundaria) ──
  const quickAccessRow = (
    <div className="flex flex-wrap gap-2">
      <QuoteSectionButton
        icon={<Receipt size={14} />}
        label="Invoice"
        complete={isInvoiceComplete(state)}
        valueLabel={state.kind === 'final' ? 'Final' : 'Preventa'}
        onClick={() => setInvoiceModalOpen(true)}
      />
      <QuoteSectionButton
        icon={<Building2 size={14} />}
        label="Oficina"
        complete={state.officeVehicleId != null}
        onClick={() => setOfficeModalOpen(true)}
      />
      <QuoteSectionButton
        icon={<UserRound size={14} />}
        label="Cliente"
        complete={selectedLead != null}
        valueLabel={selectedLead?.name}
        onClick={() => setClientModalOpen(true)}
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
          modal con el flujo real de selección/creación. */}
        <QuoteVehiclePostButton
          title={state.title}
          vehicleName={state.linkedVehicle?.name}
          imageUrl={state.linkedVehicle?.image_url}
          warning={deliveredQuote != null}
          quotedCount={quoteHistory.length}
          onClick={() => setVehicleModalOpen(true)}
        />

        <div className="grid gap-5 grid-cols-1 xl:grid-cols-2">
          <div className="flex h-full flex-col">
            <div className="space-y-3">
              {/* Tipos de cambio */}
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

              {/* FOB / MSRP */}
              <XCell
                label={live ? 'PRECIO BASE' : 'VALOR TABLA (FOB o MSRP)'}
                value={state.fob_or_msrp}
                onChange={(v) => update({ fob_or_msrp: v })}
                color="yellow"
                onHelp={() => setShowFobModal(true)}
                {...(isUsaChile
                  ? { disabledReason: 'No aplica para USA → Chile' }
                  : {})}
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
            <div className="hidden xl:block mt-auto pt-3 space-y-3">
              {/* Garantía de participación (arriba del total) */}
              {warrantySection}

              <QuoteTotalCard
                computed={computed}
                warranty={state.showParticipationGuarantee}
                participationGuaranteePercent={
                  state.participation_guarantee_percent
                }
                exchangeMode={effExchangeMode}
                customsDollar={state.customs_dollar}
                exchangeLabels={exchangeLabels}
                showBob={effShowBob}
              />
            </div>
          </div>

          <div className="space-y-3">
            {/* Subasta */}
            <XCell
              label="Remate Aproximado"
              value={state.auction}
              onChange={(v) => update({ auction: v })}
              color="yellow"
            />

            {/* Cuenta especial USA (debajo de remate aproximado) */}
            {specialAccountSection}

            {/* Fees */}
            <XCell
              label="Fees / Tarifa USA"
              value={fees}
              onChange={(v) =>
                update({
                  fees_percent:
                    state.auction > 0 ? v / state.auction : state.fees_percent,
                })
              }
              defaultValue={state.auction * defaults.fees_percent}
              formulaValue={state.fees_percent}
              onFormulaChange={(v) => update({ fees_percent: v })}
              formulaDefaultValue={defaults.fees_percent}
              formulaHint={`Editar % · ahora: ${(state.fees_percent * 100).toFixed(2)}% de la subasta`}
              formulaFormat="pct"
              color="yellow"
              formulaDefaultSetting={{
                key: 'quote_fees_percent',
                label: 'Fees / Tarifa USA',
              }}
              onRevert={() => update({ fees_percent: defaults.fees_percent })}
              onRevertFormula={() =>
                update({ fees_percent: defaults.fees_percent })
              }
            />

            {/* Transferencia */}
            <XCell
              label="Transferencia a USA"
              value={transfer}
              onChange={(v) => {
                const base = state.auction + fees
                update({
                  transfer_percent:
                    base > 0 ? v / base : state.transfer_percent,
                })
              }}
              defaultValue={(state.auction + fees) * defaults.transfer_percent}
              formulaValue={state.transfer_percent}
              onFormulaChange={(v) => update({ transfer_percent: v })}
              formulaDefaultValue={defaults.transfer_percent}
              formulaHint={`Editar % · ahora: ${(state.transfer_percent * 100).toFixed(2)}% de (subasta + fees)`}
              formulaFormat="pct"
              color="yellow"
              formulaDefaultSetting={{
                key: 'quote_transfer_percent',
                label: 'Transferencia a USA',
              }}
              onRevert={() =>
                update({ transfer_percent: defaults.transfer_percent })
              }
              onRevertFormula={() =>
                update({ transfer_percent: defaults.transfer_percent })
              }
            />

            {/* Tipo de vehículo (debajo de transferencia USA) */}
            {vehicleTypeSection}

            {/* Costos específicos del tipo */}
            <div className="grid grid-cols-2 gap-3">
              <XCell
                label="Grúa"
                value={state.crane}
                onChange={(v) => update({ crane: v })}
                color="green"
              />
              <XCell
                label="Transporte"
                value={state.transport}
                onChange={(v) => update({ transport: v })}
                color="green"
                onHelp={() => setShowTransportModal(true)}
              />
              <div className="col-span-2">
                <XCell
                  label="Comisión"
                  value={state.commission}
                  onChange={(v) => update({ commission: v })}
                  defaultValue={defaults.commission}
                  color="green"
                  defaultSetting={{
                    key: 'quote_commission',
                    label: 'Comisión',
                  }}
                />
              </div>
              <div className="col-span-2">
                <XCell
                  label="Documentacion de ingreso"
                  value={state.documentation}
                  onChange={(v) => update({ documentation: v })}
                  defaultValue={defaults.documentation}
                  color="green"
                  defaultSetting={{
                    key: 'quote_documentation',
                    label: 'Documentación de ingreso',
                  }}
                  {...(!showDoc
                    ? {
                        disabledReason:
                          'Solo para vehículos Auto Gasolina o Híbrido / Eléctrico',
                      }
                    : {})}
                />
              </div>
              <div className="col-span-2">
                <XCell
                  label="Costo Export. Híbrido / Eléctrico"
                  value={state.hybrid_export_cost}
                  onChange={(v) => update({ hybrid_export_cost: v })}
                  defaultValue={defaults.hybrid_export_cost}
                  color="green"
                  defaultSetting={{
                    key: 'quote_hybrid_export_cost',
                    label: 'Costo export. híbrido / eléctrico',
                  }}
                  {...(!showHybrid
                    ? {
                        disabledReason:
                          'Solo para vehículos Híbrido / Eléctrico',
                      }
                    : {})}
                />
              </div>
            </div>

            {/* Póliza — editar ajusta fob_or_msrp */}
            <XCell
              label="Póliza (USD)"
              value={computed.computed_policy + computed.computed_tax_total}
              onChange={(newTotal) => {
                const newFobMsrp = solvePurchaseFromPoliza({
                  newTotal,
                  policyTotal: computed.computed_policy,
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
                if (newFobMsrp !== null) {
                  update({ fob_or_msrp: newFobMsrp })
                }
              }}
              color="yellow"
              {...(!showPolicy
                ? { disabledReason: 'No aplica para USA → Chile' }
                : {})}
            />
          </div>
        </div>

        {/* Impuestos */}
        {taxCells}

        {/* Configuración avanzada (debajo de los impuestos) */}
        <AdvancedConfigSection
          {...sectionProps}
          showPolicy={showPolicy}
          advancedModified={advancedModified}
          onReset={resetAdvanced}
        />

        {/* Total */}
        <div className="xl:hidden">
          <QuoteTotalCard
            computed={computed}
            warranty={state.showParticipationGuarantee}
            participationGuaranteePercent={
              state.participation_guarantee_percent
            }
            exchangeMode={effExchangeMode}
            customsDollar={state.customs_dollar}
            exchangeLabels={exchangeLabels}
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
        open={vehicleModalOpen}
        onClose={() => setVehicleModalOpen(false)}
        title="Vehículo"
        size="lg"
      >
        <VehicleTab
          exchangeMode={effExchangeMode}
          title={state.title}
          linkedVehicle={state.linkedVehicle}
          vehicleIncomplete={state.linkedVehicle?.vehicleIncomplete}
          onTitleChange={(t) => update({ title: t })}
          onSelectVehicle={vehicle.handleSelectVehicle}
          onOpenCreate={vehicle.handleOpenManual}
          onImported={vehicle.handleOpenImported}
          onUnlinkVehicle={vehicle.handleUnlinkVehicle}
          onEditVehicle={vehicle.handleEditVehicle}
          deliveredWarning={
            deliveredQuote
              ? {
                  author: deliveredAuthor,
                  createdAt: deliveredQuote.created_at,
                  onPreview: () => openPreview(deliveredQuote),
                }
              : null
          }
          quoteHistory={quoteHistory}
          onPreviewQuote={openPreviewById}
        />
      </Drawer>

      <Drawer
        open={officeModalOpen}
        onClose={() => setOfficeModalOpen(false)}
        title="Vehículo de Oficina"
        size="lg"
      >
        <OfficeVehiclePicker
          selectedId={state.officeVehicleId}
          live={live}
          onSelect={(v) =>
            update({
              officeVehicleId: v?.id ?? null,
              ...(v && !state.title.trim() ? { title: v.title } : {}),
            })
          }
        />
      </Drawer>

      <Drawer
        open={clientModalOpen}
        onClose={() => setClientModalOpen(false)}
        title="Cliente"
        size="lg"
      >
        <QuoteClientTab
          selectedLead={selectedLead}
          onSelect={handleLeadChange}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
        />
      </Drawer>

      <Drawer
        open={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        title="Invoice"
      >
        <InvoiceTab
          state={state}
          update={update}
          live={live}
          pendingAttachments={pendingAttachments}
          onAddAttachment={addPendingAttachment}
          onRemoveAttachment={removePendingAttachment}
        />
      </Drawer>

      {/* ── Modales de ayuda ─────────────────────────────────────────────── */}
      <QuoteModals
        state={state}
        update={update}
        vehicle={vehicle}
        transport={{
          open: showTransportModal,
          onClose: () => setShowTransportModal(false),
          isChile: isUsaChile,
        }}
        fob={{ open: showFobModal, onClose: () => setShowFobModal(false) }}
        tax={{ open: showTaxModal, onClose: () => setShowTaxModal(false) }}
        depreciation={{
          open: showDepreciationModal,
          onClose: () => setShowDepreciationModal(false),
          initialScope: state.vehicleType === 'moto' ? 'usa_moto' : 'usa',
        }}
      />

      {/* ── Preview de la cotización exportable ──────────────────────────── */}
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
              context={
                {
                  ...buildUsaCardContext({
                    ...buildWizardPreviewParams(
                      state,
                      computed,
                      asesor,
                      effExchangeMode,
                      effShowBob,
                    ),
                    exchangeLabels,
                    hideCurrency: live,
                  }),
                  exchange_label_official: exchangeLabels.official,
                  exchange_label_blue: exchangeLabels.blue,
                  exchange_label_unified: exchangeLabels.unified,
                  exchange_label_customs: exchangeLabels.customs,
                } as unknown as CardContext
              }
              logoUrl={logoBase64}
            />
          ) : (
            <CardTemplateUnavailable />
          )}
        </div>
      </Modal>

      {/* ── Cotización anterior del vehículo (entregada o del historial),
          mismas acciones, sin Compartir ─────────────────────────────────── */}
      <Modal
        open={showPrevPreview}
        onClose={() => setShowPrevPreview(false)}
        title={
          previewQuote && isDeliveredQuoteEntry(previewQuote)
            ? 'Última cotización entregada'
            : 'Cotización anterior'
        }
      >
        {previewLoading ? (
          <div className="flex justify-center py-10">
            <Loader2
              size={18}
              className="animate-spin text-(--color-ink-faint)"
            />
          </div>
        ) : previewQuote ? (
          <QuoteQuickDrawerBody
            quote={previewQuote}
            currentUserId={currentUserId}
            currentUserRole={currentUserRole}
            hideShare
            onRequote={handleRequote}
            onDeleted={() => setShowPrevPreview(false)}
            exchangeMode={effExchangeMode}
            showBob={effShowBob}
          />
        ) : (
          <p className="py-10 text-center text-sm text-(--color-ink-faint)">
            No se pudo cargar la cotización.
          </p>
        )}
      </Modal>
    </>
  )
}
