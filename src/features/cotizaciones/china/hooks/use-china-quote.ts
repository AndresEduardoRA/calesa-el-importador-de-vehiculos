'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useLive } from '@/features/live/components/live-provider'
import {
  computeChinaQuote,
  defaultChinaInputs,
  chinaNominalTotalUsd,
  resolveNewChinaComponents,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  saveChinaQuote,
  updateChinaQuote,
} from '@/features/cotizaciones/china/actions'
import { fetchCatalogVehicleById } from '@/features/cotizaciones/china/queries/catalog-vehicles.client'
import { fetchTaxReference } from '@/features/cotizaciones/queries/tax-reference.client'
import { fetchTransportRoute } from '@/features/cotizaciones/queries/transport-routes.client'
import { useReturnTo } from '@/hooks/use-return-to'
import type { AppSettings } from '@/types/database'
import {
  quoteRates,
  type ChinaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'
import {
  quoteExchangeLabels,
  rateForMode,
  usdEquivalentAtRate,
} from '@/features/configuracion/lib/quote-settings'
import {
  resolveTaxVehicleType,
  resolveTransportRate,
} from '@/features/configuracion/lib/tax-transport-resolver'
import type {
  CatalogVehicleCard,
  ExchangeMode,
} from '@/features/cotizaciones/types'
import type {
  ChinaKind,
  ChinaPrefill,
  ChinaState,
  SelectedLead,
} from '@/features/cotizaciones/china/types'
import { buildChinaCardContext } from '@/features/cotizaciones/lib/card-context/china'

/**
 * Motor del wizard China: estado, cálculo, precio negociado/MSRP, guardado y
 * configuración avanzada. La presentación (JSX + visibilidad de modales) vive en
 * `ChinaQuote`.
 */
export function useChinaQuote({
  settings,
  formula,
  formulaVersionId,
  prefill,
  asesor,
  exchangeMode,
  showBob,
  editQuoteId,
}: {
  settings: AppSettings
  /** Params de la versión de CHINA con la que se cotiza — nunca los de USA. */
  formula: ChinaFormulaParams
  /** Id que se persiste; `null` = cotización anterior al versionado. */
  formulaVersionId: string | null
  prefill?: ChinaPrefill | undefined
  asesor: string
  exchangeMode: ExchangeMode
  showBob: boolean
  /** Si viene, se EDITA esa cotización en vez de crear una nueva. */
  editQuoteId?: string | undefined
}) {
  const rates = useMemo(() => quoteRates(settings), [settings])
  const defaults = useMemo(
    () => defaultChinaInputs(formula, rates),
    [formula, rates],
  )
  const live = useLive()

  const router = useRouter()
  const returnTo = useReturnTo()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  // Tab preventa/final reflejada en ?tab= (persiste al recargar).
  // Editando manda el `kind` guardado; creando, el tab de la URL.
  const initialKind: ChinaKind =
    prefill?.kind ??
    (searchParams.get('tab') === 'final' ? 'final' : 'preliminary')

  const [state, setState] = useState<ChinaState>(() => ({
    ...defaults,
    // Las constantes de la cotización de origen pisan a los defaults globales:
    // recotizar tiene que reproducir el número viejo, no recalcularlo con la
    // configuración de hoy. Si la cotización no las trae, quedan los defaults.
    ...(prefill?.constants ?? {}),
    // EXCEPCIÓN a la regla de arriba, ver `resolveNewChinaComponents`: si se
    // está editando o recotizando una cotización existente que no cobró
    // desconsolidación/transporte terrestre (no existían todavía), esas dos
    // valen 0 — no el default global de HOY — para no sumarle costos que esa
    // cotización nunca cobró. Una cotización nueva sin origen no entra acá
    // (no hay `prefill.constants`) y sigue arrancando del default global, vía
    // el spread de `defaults` de arriba.
    ...resolveNewChinaComponents(prefill?.constants),
    title: prefill?.title ?? '',
    catalog_vehicle_id: prefill?.catalog_vehicle_id ?? null,
    office_vehicle_id: prefill?.office_vehicle_id ?? null,
    kind: initialKind,
    fob_or_msrp: prefill?.purchase_china ?? 0,
    negotiated_price: prefill?.purchase_china ?? 0,
    negotiated_linked: true,
    transport: prefill?.transport ?? 0,
    blue_dollar: prefill?.blue_dollar ?? defaults.blue_dollar,
    official_dollar: prefill?.official_dollar ?? defaults.official_dollar,
    customs_dollar: prefill?.customs_dollar ?? defaults.customs_dollar,
    invoice_number: prefill?.invoice?.invoice_number ?? '',
    invoice_url: prefill?.invoice?.invoice_url ?? '',
    invoice_amount_usd: prefill?.invoice?.invoice_amount_usd ?? null,
    invoice_date: prefill?.invoice?.invoice_date ?? '',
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

  // En modo unificado el wizard declara un solo dólar (el paralelo): el motor
  // nunca ve el oficial que haya quedado tipeado en el XCell deshabilitado
  // (`china/components/quote/index.tsx`), para que su mensaje "no aplica en
  // modo unificado" sea cierto y no solo cosmético.
  const engineOfficialDollar =
    exchangeMode === 'unified' ? state.blue_dollar : state.official_dollar

  const computed = useMemo(
    () =>
      computeChinaQuote({
        ...state,
        fob_or_msrp: effectivePurchase,
        official_dollar: engineOfficialDollar,
      }),
    [state, effectivePurchase, engineOfficialDollar],
  )

  const displayTotalUsd = rateForMode(
    exchangeMode,
    {
      official: chinaNominalTotalUsd(
        computed.snapshot as unknown as Record<string, unknown>,
      ),
      parallel: computed.total_usd,
      customs: usdEquivalentAtRate(computed.total_bob, state.customs_dollar),
    },
    quoteExchangeLabels(settings),
  ).rate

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

  // El vinculado es estado propio, no un `find` sobre la lista: la lista pagina
  // server-side (10 por página), así que el vehículo puede no estar en la página
  // visible — o venir de `?catalog_vehicle_id=` sin haberse listado nunca.
  const [selectedVehicle, setSelectedVehicle] =
    useState<CatalogVehicleCard | null>(null)
  // El vinculado que llegó con la cotización (o por `?catalog_vehicle_id=`) y
  // no se pudo leer: la FK está y la RLS esconde la fila, o sea, está en la
  // papelera. Una China con unidad de Oficina se queda viva anclada a la
  // unidad cuando su modelo se va (docs/papelera-vehiculos.md §2.1, §1.4
  // punto 4). Es un estado aparte de "cargando" para no rotular antes de que
  // responda la lectura.
  const [linkedVehicleHidden, setLinkedVehicleHidden] = useState(false)

  const prefillVehicleId = prefill?.catalog_vehicle_id ?? null
  useEffect(() => {
    if (!prefillVehicleId) {
      return
    }
    let active = true
    fetchCatalogVehicleById(prefillVehicleId)
      .then((v) => {
        if (!active) {
          return
        }
        if (v) {
          setSelectedVehicle(v)
        } else {
          setLinkedVehicleHidden(true)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [prefillVehicleId])

  // ── Sugerencia de tipo fiscal / transporte al vincular un vehículo ──────
  // Editable siempre: el asesor puede pisar la sugerencia, y una vez que lo
  // hace (`manualRef`) no se le vuelve a sugerir nada en esa celda, ni al
  // cambiar de vehículo. Es estado de sesión del wizard, no de `ChinaState`:
  // nunca sobrevive a un guardado ni hace falta que lo haga, porque editar
  // una cotización ya guardada (`editQuoteId`) nunca dispara esto.
  const manualRef = useRef({
    ga: false,
    iva: false,
    ice: false,
    transport: false,
  })
  const latestVehicleIdRef = useRef<string | null>(null)
  const [gaSuggested, setGaSuggested] = useState(false)
  const [ivaSuggested, setIvaSuggested] = useState(false)
  const [iceSuggested, setIceSuggested] = useState(false)
  const [transportSuggested, setTransportSuggested] = useState(false)

  const markTaxManual = useCallback((field: 'ga' | 'iva' | 'ice') => {
    manualRef.current[field] = true
    if (field === 'ga') {
      setGaSuggested(false)
    }
    if (field === 'iva') {
      setIvaSuggested(false)
    }
    if (field === 'ice') {
      setIceSuggested(false)
    }
  }, [])

  const markTransportManual = useCallback(() => {
    manualRef.current.transport = true
    setTransportSuggested(false)
  }, [])

  // Al elegir un vehículo del catálogo: prellena título + compra + id (editable).
  const selectCatalogVehicle = useCallback(
    (v: CatalogVehicleCard) => {
      setSelectedVehicle(v)
      setLinkedVehicleHidden(false)
      update({
        catalog_vehicle_id: v.id,
        title: v.description,
        fob_or_msrp: v.purchase_price_china ?? 0,
        negotiated_price: v.purchase_price_china ?? 0,
        negotiated_linked: true,
      })
      latestVehicleIdRef.current = v.id

      // Editar una cotización ya guardada nunca recalcula un tributo solo:
      // esa cotización ya tiene un número que vio un cliente.
      if (editQuoteId != null) {
        return
      }

      const attrs = { bodyStyle: v.body_style, fuelType: v.fuel_type }

      if (
        !manualRef.current.ga ||
        !manualRef.current.iva ||
        !manualRef.current.ice
      ) {
        fetchTaxReference()
          .then(({ vehicleTypes }) => {
            if (latestVehicleIdRef.current !== v.id) {
              return
            }
            const match = resolveTaxVehicleType(attrs, vehicleTypes)
            if (!match) {
              return
            }
            const patch: Partial<ChinaState> = {}
            if (!manualRef.current.ga) {
              patch.ga_percent = match.ga
            }
            if (!manualRef.current.iva) {
              patch.iva_percent = match.iva
            }
            // ice === null => "variable": depende de la tabla de tramos por
            // año/cilindrada, no de carrocería/combustible. No se sugiere.
            if (!manualRef.current.ice && match.ice != null) {
              patch.ice_percent = match.ice
            }
            if (Object.keys(patch).length === 0) {
              return
            }
            update(patch)
            if (!manualRef.current.ga) {
              setGaSuggested(true)
            }
            if (!manualRef.current.iva) {
              setIvaSuggested(true)
            }
            if (!manualRef.current.ice && match.ice != null) {
              setIceSuggested(true)
            }
          })
          .catch(() => {})
      }

      if (!manualRef.current.transport) {
        fetchTransportRoute('china')
          .then((route) => {
            if (latestVehicleIdRef.current !== v.id || !route) {
              return
            }
            const match = resolveTransportRate(
              { bodyStyle: v.body_style },
              route.rates,
            )
            // office_price es el costo real de transporte (alimenta
            // `i.transport` del motor); client_price ("Para vendedores") es
            // otro concepto y no participa del cálculo.
            if (
              !match ||
              match.office_price == null ||
              manualRef.current.transport
            ) {
              return
            }
            update({ transport: match.office_price })
            setTransportSuggested(true)
          })
          .catch(() => {})
      }
    },
    [update, editQuoteId],
  )

  const unlinkCatalogVehicle = useCallback(() => {
    setSelectedVehicle(null)
    setLinkedVehicleHidden(false)
    update({ catalog_vehicle_id: null })
    latestVehicleIdRef.current = null
    setGaSuggested(false)
    setIvaSuggested(false)
    setIceSuggested(false)
    setTransportSuggested(false)
  }, [update])

  /**
   * Refresca la card del vinculado (título/precio/foto) tras editarlo desde
   * el catálogo, sin tocar `state` — el precio acordado de la cotización es
   * independiente del precio publicado una vez vinculado. No-op si el id
   * editado no es el vinculado actual (p.ej. se acaba de crear uno nuevo).
   */
  const refreshSelectedVehicle = useCallback((v: CatalogVehicleCard) => {
    setSelectedVehicle((prev) => (v.id === prev?.id ? v : prev))
  }, [])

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

  const cardContext = buildChinaCardContext({
    date: new Date().toLocaleDateString('es-BO', {
      timeZone: 'America/La_Paz',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    title: (state.title || '‎').toUpperCase(),
    asesor,
    snapshot: computed.snapshot as unknown as Record<string, unknown>,
    customsDollar: state.customs_dollar,
    exchangeMode,
    exchangeLabels: quoteExchangeLabels(settings),
    showBob,
    hideCurrency: live,
  })
  const labels = quoteExchangeLabels(settings)
  const cardContextWithLabels = {
    ...cardContext,
    exchange_label_official: labels.official,
    exchange_label_blue: labels.blue,
    exchange_label_unified: labels.unified,
    exchange_label_customs: labels.customs,
  }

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
      office_vehicle_id: _ov,
      kind: _k,
      negotiated_price: _np,
      negotiated_linked: _nl,
      invoice_number: _in,
      invoice_url: _iu,
      invoice_amount_usd: _ia,
      invoice_date: _id,
      ...inputs
    } = state
    void _t
    void _c
    void _ov
    void _k
    void _np
    void _nl
    void _in
    void _iu
    void _ia
    void _id
    // Usa la compra efectiva (negociado si está desvinculado) y el oficial
    // coaccionado (unificado) en el cálculo — el mismo par que ya usa
    // `computed`, para que lo persistido no diverja de lo que se vio en pantalla.
    const engineInputs = {
      ...inputs,
      fob_or_msrp: effectivePurchase,
      official_dollar: engineOfficialDollar,
    }
    const links = {
      catalog_vehicle_id: state.catalog_vehicle_id,
      office_vehicle_id: state.office_vehicle_id,
      lead_id: selectedLead?.id ?? null,
      title: state.title.trim() || null,
      kind: state.kind,
      exchange_mode: exchangeMode,
      show_bob: showBob,
      formula_version_id: formulaVersionId,
      invoice_number: state.invoice_number || null,
      invoice_url: state.invoice_url || null,
      invoice_amount_usd: state.invoice_amount_usd,
      invoice_date: state.invoice_date || null,
    }

    // Ya no hay `redirect()` dentro de la action, así que tampoco hace falta
    // dejar burbujear el NEXT_REDIRECT: la navegación se decide acá, y editar
    // vuelve al drawer de la cotización en vez de al listado pelado.
    const res = editQuoteId
      ? await updateChinaQuote(editQuoteId, engineInputs, links).catch(
          (e: unknown) => ({
            error: e instanceof Error ? e.message : 'Error al guardar.',
          }),
        )
      : await saveChinaQuote(engineInputs, links).catch((e: unknown) => ({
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
    // `saving` sigue activo hasta la navegación: un segundo click crearía
    // una cotización duplicada.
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

  const taxBaseAfterGa =
    computed.poliza.computed_cif + computed.poliza.computed_tax_ga

  return {
    defaults,
    state,
    update,
    setKind,
    setPurchase,
    effectivePurchase,
    computed,
    displayTotalUsd,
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
    cardContext: cardContextWithLabels,
    logoBase64,
  }
}
