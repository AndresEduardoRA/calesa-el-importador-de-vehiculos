'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import {
  computeDealerQuote,
  dealerContainerDefaults,
  dealerQuoteError,
  defaultDealerInputs,
  type DealerContainer,
  type DealerInputs,
  type DealerLinks,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import {
  saveDealerQuote,
  updateDealerQuote,
} from '@/features/cotizaciones/dealer/actions'
import { buildDealerCardContext } from '@/features/cotizaciones/lib/card-context/dealer'
import { useReturnTo } from '@/hooks/use-return-to'
import {
  quoteRates,
  type DealerFormulaParams,
} from '@/features/configuracion/lib/quote-formula'
import type { AppSettings } from '@/types/database'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type {
  DealerPrefill,
  DealerState,
  SelectedLead,
} from '@/features/cotizaciones/dealer/types'

/**
 * Estado, cálculo y guardado del cotizador Compra dealer USA. La presentación
 * vive en `DealerQuote`. Calco de `use-office-quote.ts`, sin vehículo
 * vinculado, sin invoice y sin `kind`: es siempre preventa.
 */
export function useDealerQuote({
  settings,
  formula,
  formulaVersionId,
  prefill,
  exchangeMode,
  showBob,
  asesor,
  hideCurrency = false,
  editQuoteId,
}: {
  settings: AppSettings
  /** Los params de la versión publicada de dealer. */
  formula: DealerFormulaParams
  formulaVersionId: string | null
  prefill?: DealerPrefill | undefined
  exchangeMode: ExchangeMode
  showBob: boolean
  /** Para la vista previa de la tarjeta. */
  asesor: string
  /** Modo Live: la vista previa oculta los símbolos de moneda. */
  hideCurrency?: boolean | undefined
  /** Si viene, se está EDITANDO esa cotización: «Guardar» actualiza la fila. */
  editQuoteId?: string | undefined
}) {
  const rates = useMemo(() => quoteRates(settings), [settings])
  const router = useRouter()
  const returnTo = useReturnTo()

  // Los montos del prefill (recotizar o editar) pisan a los defaults de la
  // fórmula; lo que no trae, el default del contenedor que traiga.
  const [state, setState] = useState<DealerState>(() => ({
    ...defaultDealerInputs(formula, rates, prefill?.inputs?.container ?? 20),
    // El export híbrido arranca apagado: sólo suma si se enciende (o si lo
    // trae el prefill de una cotización que lo guardó).
    hybrid_export_cost: null,
    ...prefill?.inputs,
    title: prefill?.title ?? '',
  }))

  // Los defaults contra los que el XCell pinta el anillo «modificado»: los
  // del contenedor elegido (transporte y export cambian con él).
  const defaults = useMemo(
    () => defaultDealerInputs(formula, rates, state.container),
    [formula, rates, state.container],
  )

  const update = useCallback(
    (u: Partial<DealerState>) => setState((prev) => ({ ...prev, ...u })),
    [],
  )

  /** Cambiar de contenedor repone transporte y export híbrido a los del
   * contenedor nuevo (son dos bloques distintos en el Excel). Con el
   * switch apagado sigue apagado. */
  const setContainer = useCallback(
    (container: DealerContainer) => {
      const next = dealerContainerDefaults(formula, container)
      setState((prev) => ({
        ...prev,
        container,
        transport: next.transport,
        hybrid_export_cost:
          prev.hybrid_export_cost === null ? null : next.hybrid_export_cost,
      }))
    },
    [formula],
  )

  const inputs: DealerInputs = useMemo(() => {
    const { title: _title, ...engine } = state
    return engine
  }, [state])

  const computed = useMemo(() => computeDealerQuote(inputs), [inputs])

  // ── Logo y contexto de la vista previa de la tarjeta ────────────────────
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

  const cardContext = buildDealerCardContext({
    date: new Date().toLocaleDateString('es-BO', {
      timeZone: 'America/La_Paz',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    title: (state.title || '‎').toUpperCase(),
    asesor,
    container: state.container,
    dealerPrice: state.dealer_price,
    fees: computed.fees,
    transferPercent: state.transfer_percent,
    transferUsa: computed.transfer,
    crane: state.crane,
    transport: state.transport,
    hybridExportRemoved: state.hybrid_export_cost === null,
    hybridExportCost: computed.hybrid_export,
    commission: state.commission,
    documentation: state.documentation,
    nationalization: computed.nationalization_usd,
    blueDollar: state.blue_dollar,
    officialDollar: state.official_dollar,
    totalUsdBlue: computed.total_usd_blue,
    totalUsdNominal: computed.total_usd,
    totalBob: computed.total_bob,
    exchangeMode,
    showBob,
    hideCurrency,
  })

  const [selectedLead, setSelectedLead] = useState<SelectedLead>(
    prefill?.lead ?? null,
  )
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const links: DealerLinks = {
    lead_id: selectedLead?.id ?? null,
    title: state.title.trim() || null,
    exchange_mode: exchangeMode,
    show_bob: showBob,
    formula_version_id: formulaVersionId,
  }

  async function handleSave() {
    // La misma validación que corre el servidor, para avisar sin ida y vuelta.
    const invalid = dealerQuoteError(inputs, links)
    if (invalid) {
      setSaveError(invalid)
      return
    }
    setSaving(true)
    setSaveError(null)

    const res = editQuoteId
      ? await updateDealerQuote(editQuoteId, inputs, links).catch(
          (e: unknown) => ({
            error: e instanceof Error ? e.message : 'Error al guardar.',
          }),
        )
      : await saveDealerQuote(inputs, links).catch((e: unknown) => ({
          error: e instanceof Error ? e.message : 'Error al guardar.',
        }))

    if (res.error != null) {
      setSaveError(res.error)
      setSaving(false)
      return
    }

    const quoteId = editQuoteId ?? ('id' in res ? res.id : undefined)
    if (!quoteId) {
      setSaveError('No se pudo guardar la cotización.')
      setSaving(false)
      return
    }

    toast.success(
      editQuoteId ? 'Cotización actualizada.' : 'Cotización creada.',
    )
    // `saving` sigue activo hasta la navegación: un segundo click crearía una
    // cotización duplicada.
    router.push(returnTo ?? `/cotizaciones?quote=${quoteId}`)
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

  return {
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
  }
}
