'use client'

import { useCallback, useMemo, useState } from 'react'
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
import { saveDealerQuote } from '@/features/cotizaciones/dealer/actions'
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
 * Estado, cálculo y guardado del cotizador Compra directa USA. La presentación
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
}: {
  settings: AppSettings
  /** Los params de la versión publicada de dealer. */
  formula: DealerFormulaParams
  formulaVersionId: string | null
  prefill?: DealerPrefill | undefined
  exchangeMode: ExchangeMode
  showBob: boolean
}) {
  const rates = useMemo(() => quoteRates(settings), [settings])
  const router = useRouter()
  const returnTo = useReturnTo()

  const [state, setState] = useState<DealerState>(() => ({
    ...defaultDealerInputs(formula, rates, 20),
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
   * contenedor nuevo (son dos bloques distintos en el Excel). Un export
   * quitado sigue quitado. */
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

    const res = await saveDealerQuote(inputs, links).catch((e: unknown) => ({
      error: e instanceof Error ? e.message : 'Error al guardar.',
      id: undefined,
    }))

    if (res.error != null || !res.id) {
      setSaveError(res.error ?? 'No se pudo guardar la cotización.')
      setSaving(false)
      return
    }

    toast.success('Cotización creada.')
    // `saving` sigue activo hasta la navegación: un segundo click crearía una
    // cotización duplicada.
    router.push(returnTo ?? `/cotizaciones?quote=${res.id}`)
  }

  return {
    defaults,
    state,
    update,
    setContainer,
    computed,
    selectedLead,
    setSelectedLead,
    saving,
    saveError,
    handleSave,
  }
}
