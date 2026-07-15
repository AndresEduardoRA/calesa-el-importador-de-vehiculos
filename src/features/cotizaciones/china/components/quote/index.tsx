'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  ImageOff,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Ship,
  User,
  UserCheck,
  X,
} from 'lucide-react'
import { cn, fmtUsd, fmtBob } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import { Modal } from '@/components/ui/modal'
import { XCell } from '@/features/cotizaciones/components/x-cell'
import { LeadCombobox } from '@/features/cotizaciones/components/lead-combobox'
import { DP_BY_YEAR_CHINA } from '@/features/cotizaciones/const'
import { ChinaTransportModal } from '@/features/cotizaciones/china/components/quote/transport-modal'
import { ChinaCommissionModal } from '@/features/cotizaciones/china/components/quote/commission-modal'
import { TaxModal } from '@/features/cotizaciones/components/tax-modal'
import { ChinaQuoteExportCard } from '@/features/cotizaciones/china/components/quote/client-quote-result-image'
import { CatalogVehicleModal } from '@/features/cotizaciones/china/components/quote/catalog-vehicle-modal'
import {
  computeChinaQuote,
  defaultChinaInputs,
  buildChinaExportData,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/quote'
import { saveChinaQuote } from '@/features/cotizaciones/china/actions'
import type {
  AppSettings,
  CatalogCategory,
  CatalogVehicle,
  CatalogVehicleImage,
} from '@/types/database'

export type CatalogVehicleCard = CatalogVehicle & {
  images: Pick<CatalogVehicleImage, 'url'>[]
}

export interface ChinaPrefill {
  catalog_vehicle_id: string | null
  title?: string | undefined
  purchase_china?: number | undefined
  transport?: number | undefined
  blue_dollar?: number | undefined
  official_dollar?: number | undefined
  lead?: { id: string; name: string } | null | undefined
}

type ChinaKind = 'preliminary' | 'final'

type ChinaState = ChinaInputs & {
  title: string
  catalog_vehicle_id: string | null
  kind: ChinaKind
  /** Precio negociado: cuando está desvinculado reemplaza al MSRP en el cálculo. */
  negotiated_price: number
  /** true = sincronizado con el MSRP de tabla (`fob_or_msrp`). */
  negotiated_linked: boolean
}

type SelectedLead = { id: string; name: string } | null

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
  const defaults = useMemo(() => defaultChinaInputs(settings), [settings])
  const live = useLive()

  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  // Tab preventa/final reflejada en ?tab= (persiste al recargar).
  const initialKind: ChinaKind =
    searchParams.get('tab') === 'final' ? 'final' : 'preliminary'

  const [state, setState] = useState<ChinaState>(() => ({
    ...defaults,
    title: prefill?.title ?? '',
    catalog_vehicle_id: prefill?.catalog_vehicle_id ?? null,
    kind: initialKind,
    fob_or_msrp: prefill?.purchase_china ?? 0,
    negotiated_price: prefill?.purchase_china ?? 0,
    negotiated_linked: true,
    transport: prefill?.transport ?? 0,
    blue_dollar: prefill?.blue_dollar ?? defaults.blue_dollar,
    official_dollar: prefill?.official_dollar ?? defaults.official_dollar,
  }))

  const update = useCallback(
    (u: Partial<ChinaState>) => setState((prev) => ({ ...prev, ...u })),
    [],
  )

  // Cambia preventa/final y lo refleja en la URL (?tab=).
  const setKind = useCallback(
    (kind: ChinaKind) => {
      update({ kind })
      const params = new URLSearchParams(Array.from(searchParams.entries()))
      params.set('tab', kind === 'final' ? 'final' : 'preventa')
      router.replace(`${pathname}?${params.toString()}`, { scroll: false })
    },
    [update, searchParams, pathname, router],
  )

  // Compra usada en el cálculo: el MSRP de tabla mientras está sincronizado, o
  // el precio negociado una vez desvinculado.
  const effectivePurchase = state.negotiated_linked
    ? state.fob_or_msrp
    : state.negotiated_price

  const computed = useMemo(
    () => computeChinaQuote({ ...state, fob_or_msrp: effectivePurchase }),
    [state, effectivePurchase],
  )

  // Escribe la compra: si está sincronizada, mantiene MSRP y negociado en par;
  // si está desvinculada, solo actualiza el negociado.
  const setPurchase = useCallback(
    (v: number) =>
      setState((prev) =>
        prev.negotiated_linked
          ? { ...prev, fob_or_msrp: v, negotiated_price: v }
          : { ...prev, negotiated_price: v },
      ),
    [],
  )

  const [selectedLead, setSelectedLead] = useState<SelectedLead>(
    prefill?.lead ?? null,
  )

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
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

  const activeVehicles = useMemo(
    () => vehicles.filter((v) => v.is_active),
    [vehicles],
  )
  const selectedVehicle = state.catalog_vehicle_id
    ? (activeVehicles.find((v) => v.id === state.catalog_vehicle_id) ?? null)
    : null

  // Al elegir un vehículo del catálogo: prellena título + compra + id (editable).
  const selectCatalogVehicle = useCallback(
    (v: CatalogVehicle) => {
      update({
        catalog_vehicle_id: v.id,
        title: v.description,
        fob_or_msrp: v.purchase_price_china ?? 0,
        negotiated_price: v.purchase_price_china ?? 0,
        negotiated_linked: true,
      })
    },
    [update],
  )

  // ── Logo para la vista previa ───────────────────────────────────────────
  const [logoBase64, setLogoBase64] = useState<string | null>(null)
  useEffect(() => {
    fetch('/img/logo-text.png')
      .then((r) => r.blob())
      .then((blob) => {
        const reader = new FileReader()
        reader.onloadend = () => setLogoBase64(reader.result as string)
        reader.readAsDataURL(blob)
      })
      .catch(() => {})
  }, [])

  const exportData = buildChinaExportData({
    quoteId: 'preview',
    date: new Date().toLocaleDateString('es-BO', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    title: (state.title || '‎').toUpperCase(),
    asesor,
    snapshot: computed.snapshot as unknown as Record<string, unknown>,
    exchangeMode,
    showBob,
    hideCurrency: live,
  })

  async function handleSave() {
    if (effectivePurchase <= 0) {
      setSaveError('Ingresa el precio de compra China.')
      return
    }
    setSaving(true)
    setSaveError(null)
    // Extrae solo los inputs del motor (descarta title/catalog_vehicle_id/kind
    // y los campos de precio negociado, que no son inputs del motor).
    const {
      title: _t,
      catalog_vehicle_id: _c,
      kind: _k,
      negotiated_price: _np,
      negotiated_linked: _nl,
      ...inputs
    } = state
    void _t
    void _c
    void _k
    void _np
    void _nl
    // Usa la compra efectiva (negociado si está desvinculado) en el cálculo.
    await saveChinaQuote(
      { ...inputs, fob_or_msrp: effectivePurchase },
      {
        catalog_vehicle_id: state.catalog_vehicle_id,
        lead_id: selectedLead?.id ?? null,
        title: state.title.trim() || null,
        kind: state.kind,
        exchange_mode: exchangeMode,
        show_bob: showBob,
      },
    ).catch((e: unknown) => {
      // redirect() lanza este error a propósito — debe seguir burbujeando para
      // que Next.js complete la navegación (ver AppRouter's unhandledrejection).
      if (e instanceof Error && e.message === 'NEXT_REDIRECT') {
        throw e
      }
      if (e instanceof Error) {
        setSaveError(e.message)
      }
    })
    setSaving(false)
  }

  // ── Config avanzada modificada ──────────────────────────────────────────
  const advancedModified =
    state.flete !== defaults.flete ||
    state.sure_percent !== defaults.sure_percent ||
    state.gto_pto !== defaults.gto_pto ||
    state.gto_garage !== defaults.gto_garage ||
    state.utility !== defaults.utility ||
    state.policy_garage_invoice !== defaults.policy_garage_invoice ||
    state.policy_agencia !== defaults.policy_agencia ||
    state.policy_gas_and_sao !== defaults.policy_gas_and_sao ||
    state.policy_sales_invoice !== defaults.policy_sales_invoice ||
    state.policy_storage !== defaults.policy_storage

  function resetAdvanced() {
    update({
      flete: defaults.flete,
      sure_percent: defaults.sure_percent,
      gto_pto: defaults.gto_pto,
      gto_garage: defaults.gto_garage,
      utility: defaults.utility,
      ga_percent: defaults.ga_percent,
      iva_percent: defaults.iva_percent,
      ice_percent: defaults.ice_percent,
      policy_garage_invoice: defaults.policy_garage_invoice,
      policy_agencia: defaults.policy_agencia,
      policy_gas_and_sao: defaults.policy_gas_and_sao,
      policy_sales_invoice: defaults.policy_sales_invoice,
      policy_storage: defaults.policy_storage,
    })
  }

  const taxBaseAfterGa =
    computed.poliza.computed_cif + computed.poliza.computed_tax_ga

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

// ─────────────────────────────────────────────────────────────────────────────
// Título inteligente: buscador sobre el catálogo + toolbar (cliente/preview)
// ─────────────────────────────────────────────────────────────────────────────

function CatalogTitleInput({
  title,
  onTitleChange,
  vehicles,
  selectedVehicle,
  onSelectVehicle,
  onUnlink,
  onBrowse,
  canManageCatalog,
  onCreate,
  onEdit,
  kind,
  onToggleKind,
  selectedLead,
  onOpenClient,
  onShowPreview,
}: {
  title: string
  onTitleChange: (t: string) => void
  vehicles: CatalogVehicle[]
  selectedVehicle: CatalogVehicle | null
  onSelectVehicle: (v: CatalogVehicle) => void
  onUnlink: () => void
  onBrowse: () => void
  canManageCatalog: boolean
  onCreate: () => void
  onEdit: () => void
  kind: ChinaKind
  onToggleKind: () => void
  selectedLead: SelectedLead
  onOpenClient: () => void
  onShowPreview: () => void
}) {
  const [open, setOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const live = useLive()

  const q = title.trim().toLowerCase()
  const results = useMemo(() => {
    if (q.length < 2) {
      return []
    }
    return vehicles
      .filter(
        (v) =>
          v.description.toLowerCase().includes(q) ||
          (v.model ?? '').toLowerCase().includes(q),
      )
      .slice(0, 8)
  }, [q, vehicles])

  const hasValue = title.length > 0
  const showDropdown = open && !selectedVehicle && q.length >= 2

  function handleBlur(e: React.FocusEvent) {
    if (dropdownRef.current?.contains(e.relatedTarget as Node)) {
      return
    }
    setOpen(false)
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        {/* Switch preventa / final — oculto en live */}
        {!live && (
          <button
            type="button"
            onClick={onToggleKind}
            className={cn(
              'mr-auto flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
              kind === 'preliminary'
                ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-400'
                : 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-400',
            )}
          >
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                kind === 'preliminary' ? 'bg-blue-500' : 'bg-green-500',
              )}
            />
            <span>{kind === 'preliminary' ? 'Preventa' : 'Final'}</span>
          </button>
        )}

        {/* Asignar/quitar cliente — oculto en live */}
        {!live && (
          <button
            type="button"
            onClick={onOpenClient}
            className={cn(
              'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
              selectedLead
                ? 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-400'
                : 'border-orange-300 bg-orange-50 text-orange-600 dark:border-orange-700 dark:bg-orange-900/20 dark:text-orange-400',
            )}
          >
            {selectedLead ? <UserCheck size={14} /> : <User size={14} />}
            <span className="max-w-35 truncate">
              {selectedLead ? selectedLead.name : 'Sin cliente'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onBrowse}
          className="flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1.5 text-sm font-medium transition-colors hover:bg-(--color-surface)"
        >
          <Ship size={14} /> Examinar catálogo
        </button>

        {canManageCatalog && (
          <button
            type="button"
            onClick={onCreate}
            className="flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1.5 text-sm font-medium transition-colors hover:bg-(--color-surface)"
          >
            <Plus size={14} /> Crear en catálogo
          </button>
        )}

        <button
          type="button"
          onClick={onShowPreview}
          className="flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1.5 text-sm font-medium transition-colors hover:bg-(--color-surface)"
        >
          <Eye size={14} /> Preview
        </button>
      </div>

      {/* Input estilo XCell azul + dropdown */}
      <div className="relative">
        <div
          className={cn(
            'group relative flex h-11 w-full items-center rounded-md border transition-colors',
            'border-blue-300/70 bg-blue-50 hover:bg-blue-100',
            'dark:border-blue-700/50 dark:bg-blue-900/25 dark:hover:bg-blue-900/35',
            'hover:border-(--color-copper) focus-within:border-(--color-copper)',
            'focus-within:ring-1 focus-within:ring-(--color-copper)',
          )}
        >
          <span
            className={cn(
              'pointer-events-none absolute left-3 z-10 inline-block select-none overflow-hidden text-ellipsis whitespace-nowrap rounded-sm leading-none transition-all duration-200 ease-out',
              hasValue
                ? 'top-0 max-w-[88%] -translate-y-1/2 bg-(--color-surface) px-1 text-[11px] font-medium text-(--color-copper)'
                : 'top-1/2 max-w-[58%] -translate-y-1/2 translate-x-6 text-sm text-(--color-ink-soft)',
            )}
          >
            Título / buscar en catálogo
          </span>
          <Search
            size={14}
            className="ml-3 shrink-0 text-(--color-ink-faint)"
          />
          <input
            type="text"
            className="h-full w-full rounded-md bg-transparent px-2 text-sm font-medium outline-none"
            placeholder={hasValue ? 'Ej. BYD Song Plus, Toyota…' : ''}
            value={title}
            onChange={(e) => {
              onTitleChange(e.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onBlur={handleBlur}
          />
          {selectedVehicle && canManageCatalog && (
            <button
              type="button"
              onClick={onEdit}
              title="Editar ítem del catálogo"
              className="mr-1 shrink-0 rounded p-1 text-(--color-ink-faint) hover:bg-(--color-copper)/10 hover:text-(--color-copper)"
            >
              <Pencil size={14} />
            </button>
          )}
          {selectedVehicle && (
            <button
              type="button"
              onClick={onUnlink}
              title="Desvincular del catálogo"
              className="mr-1.5 shrink-0 rounded p-1 text-(--color-ink-faint) hover:bg-(--color-rust)/10 hover:text-(--color-rust)"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {showDropdown && (
          <div
            ref={dropdownRef}
            className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-(--color-line) bg-(--color-surface) shadow-lg"
          >
            {results.length > 0 ? (
              <ul>
                {results.map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onSelectVehicle(v)
                        setOpen(false)
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-(--color-surface-2)"
                    >
                      <span className="min-w-0 truncate text-sm font-medium">
                        {v.description}
                      </span>
                      <span className="shrink-0 text-xs text-(--color-ink-soft)">
                        {v.purchase_price_china != null
                          ? fmtUsd(v.purchase_price_china)
                          : '—'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-1.5 p-2">
                <p className="px-1 text-xs text-(--color-ink-soft)">
                  Sin coincidencias en el catálogo.
                </p>
                {canManageCatalog && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onCreate()
                      setOpen(false)
                    }}
                    className="btn btn-ghost btn-sm gap-1.5"
                  >
                    <Plus size={13} /> Crear en catálogo
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {selectedVehicle && (
        <p className="mt-2 text-xs text-(--color-ink-faint)">
          Vinculado al catálogo · el título y la compra son editables.
        </p>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Modal examinar catálogo (categoría → ítem)
// ─────────────────────────────────────────────────────────────────────────────

function CatalogPickerModal({
  open,
  onClose,
  categories,
  vehicles,
  onPick,
}: {
  open: boolean
  onClose: () => void
  categories: CatalogCategory[]
  vehicles: CatalogVehicleCard[]
  onPick: (v: CatalogVehicle) => void
}) {
  const PAGE_SIZE = 8
  const [categoryId, setCategoryId] = useState<string>(categories[0]?.id ?? '')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)

  const q = query.trim().toLowerCase()
  const searching = q.length > 0

  // Con búsqueda: filtra en todo el catálogo. Sin búsqueda: por categoría.
  const items = vehicles
    .filter((v) =>
      searching
        ? v.description.toLowerCase().includes(q) ||
          (v.model ?? '').toLowerCase().includes(q)
        : v.category_id === categoryId,
    )
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order ||
        a.description.localeCompare(b.description),
    )

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const pageItems = items.slice(
    safePage * PAGE_SIZE,
    safePage * PAGE_SIZE + PAGE_SIZE,
  )

  return (
    <Modal open={open} onClose={onClose} title="Examinar catálogo" size="lg">
      <div className="space-y-3">
        <div className="relative">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(0)
            }}
            placeholder="Buscar en todo el catálogo…"
            className="input w-full pl-9 text-sm"
          />
        </div>

        <div
          className={cn('flex flex-wrap gap-1.5', searching && 'opacity-50')}
        >
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={searching}
              onClick={() => {
                setCategoryId(c.id)
                setPage(0)
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-sm transition-colors',
                c.id === categoryId && !searching
                  ? 'border-(--color-copper) bg-(--color-copper) text-white'
                  : 'border-(--color-line) hover:border-(--color-copper)/60',
              )}
            >
              {c.name}
            </button>
          ))}
          {categories.length === 0 && (
            <p className="text-sm text-(--color-ink-faint)">
              No hay categorías activas.
            </p>
          )}
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {pageItems.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => onPick(v)}
              className="flex flex-col gap-2 rounded-lg border border-(--color-line) p-2.5 text-left transition-colors hover:border-(--color-copper) hover:bg-(--color-surface-2)"
            >
              {v.images[0]?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={v.images[0].url}
                  alt={v.description}
                  className="aspect-video w-full rounded-lg border border-(--color-line) object-cover"
                />
              ) : (
                <div className="flex aspect-video w-full items-center justify-center gap-2 rounded-lg bg-(--color-surface-3) text-(--color-ink-faint)">
                  <ImageOff size={18} />
                  <span className="text-xs">Sin imagen</span>
                </div>
              )}
              <span className="flex w-full items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {v.description}
                  </span>
                  {v.condition && (
                    <span className="text-xs text-(--color-ink-faint)">
                      {v.condition === 'new' ? 'Nuevo' : 'Usado'}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-sm text-(--color-ink-soft)">
                  {v.purchase_price_china != null
                    ? fmtUsd(v.purchase_price_china)
                    : '—'}
                </span>
              </span>
            </button>
          ))}
          {items.length === 0 && categories.length > 0 && (
            <p className="text-sm text-(--color-ink-faint)">
              {searching
                ? 'Sin coincidencias en el catálogo.'
                : 'Sin vehículos en esta categoría.'}
            </p>
          )}
        </div>

        {/* Paginación */}
        {items.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-(--color-line) pt-3">
            <span className="text-xs text-(--color-ink-faint)">
              {safePage * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE + PAGE_SIZE, items.length)} de{' '}
              {items.length}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={safePage === 0}
                className="btn btn-ghost btn-sm disabled:opacity-40"
              >
                <ChevronLeft size={14} /> Anterior
              </button>
              <span className="px-1 text-xs text-(--color-ink-soft)">
                {safePage + 1}/{totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                disabled={safePage >= totalPages - 1}
                className="btn btn-ghost btn-sm disabled:opacity-40"
              >
                Siguiente <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Total card + Configuración avanzada
// ─────────────────────────────────────────────────────────────────────────────

function ChinaTotalCard({
  totalUsd,
  totalBob,
}: {
  totalUsd: number
  totalBob: number
}) {
  const live = useLive()
  return (
    <div className="card bg-(--color-ink) p-5 text-(--color-paper)">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Total USD
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {fmtUsd(totalUsd, live)}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {live ? 'Aprox.' : 'Aprox. Bs'}
          </p>
          <p className="mt-1 text-lg font-medium tabular-nums">
            {fmtBob(totalBob, live)}
          </p>
        </div>
      </div>
    </div>
  )
}

function AdvancedChinaConfig({
  state,
  defaults,
  update,
  cif,
  policyTotal,
  modified,
  onReset,
}: {
  state: ChinaState
  defaults: ChinaInputs
  update: (u: Partial<ChinaState>) => void
  cif: number
  policyTotal: number
  modified: boolean
  onReset: () => void
}) {
  const [open, setOpen] = useState(false)

  return (
    <div className="card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          Configuración avanzada
          {modified && (
            <span className="badge badge-copper text-xs">modificada</span>
          )}
        </span>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {open && (
        <div className="space-y-6 border-t border-(--color-line) p-5">
          <p className="text-xs text-(--color-ink-faint)">
            Constantes de la póliza (base = compra China). Clic edita el monto ·
            doble clic edita el %.
          </p>

          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
              Componentes CIF
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <XCell
                label="Flete marítimo (USD)"
                value={state.flete}
                onChange={(v) => update({ flete: v })}
                defaultValue={defaults.flete}
              />
              <XCell
                label="% Seguro"
                value={state.sure_percent}
                onChange={(v) => update({ sure_percent: v })}
                defaultValue={defaults.sure_percent}
                format="pct"
                inputStep={0.001}
              />
              <XCell
                label="Gastos PTO (USD)"
                value={state.gto_pto}
                onChange={(v) => update({ gto_pto: v })}
                defaultValue={defaults.gto_pto}
              />
              <XCell
                label="Gastos garaje (USD)"
                value={state.gto_garage}
                onChange={(v) => update({ gto_garage: v })}
                defaultValue={defaults.gto_garage}
              />
              <XCell
                label="Utilidad (USD)"
                value={state.utility}
                onChange={(v) => update({ utility: v })}
                defaultValue={defaults.utility}
              />
            </div>
            <div className="mt-2 flex items-center justify-between rounded bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
              <span>CIF (base imponible)</span>
              <span className="font-mono font-medium">{fmtUsd(cif)}</span>
            </div>
          </div>

          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
              Póliza / despacho
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <XCell
                label="Factura garaje"
                value={state.policy_garage_invoice}
                onChange={(v) => update({ policy_garage_invoice: v })}
                defaultValue={defaults.policy_garage_invoice}
              />
              <XCell
                label="Agencia"
                value={state.policy_agencia}
                onChange={(v) => update({ policy_agencia: v })}
                defaultValue={defaults.policy_agencia}
              />
              <XCell
                label="Gas y SAO"
                value={state.policy_gas_and_sao}
                onChange={(v) => update({ policy_gas_and_sao: v })}
                defaultValue={defaults.policy_gas_and_sao}
              />
              <XCell
                label="Factura ventas"
                value={state.policy_sales_invoice}
                onChange={(v) => update({ policy_sales_invoice: v })}
                defaultValue={defaults.policy_sales_invoice}
              />
              <XCell
                label="Almacenaje"
                value={state.policy_storage}
                onChange={(v) => update({ policy_storage: v })}
                defaultValue={defaults.policy_storage}
              />
            </div>
            <div className="mt-2 flex items-center justify-between rounded bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
              <span>Total despacho</span>
              <span className="font-mono font-medium">
                {fmtUsd(policyTotal)}
              </span>
            </div>
          </div>

          {modified && (
            <button
              type="button"
              onClick={onReset}
              className="btn btn-ghost btn-sm gap-1.5"
            >
              <RotateCcw size={12} /> Restablecer configuración
            </button>
          )}
        </div>
      )}
    </div>
  )
}
