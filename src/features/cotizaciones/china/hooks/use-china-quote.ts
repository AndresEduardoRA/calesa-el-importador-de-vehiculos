'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useLive } from '@/features/live/components/live-provider'
import {
  chinaPurchase,
  computeChinaQuote,
  defaultChinaInputs,
  resolveNewChinaComponents,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  chinaPricesFromPrefill,
  withMsrp,
  withMsrpFrozenPurchase,
  withMsrpLinkedPurchase,
} from '@/features/cotizaciones/china/lib/china-prices'
import {
  saveChinaQuote,
  updateChinaQuote,
} from '@/features/cotizaciones/china/actions'
import { fetchCatalogVehicleById } from '@/features/cotizaciones/china/queries/catalog-vehicles.client'
import { fetchTaxReference } from '@/features/cotizaciones/queries/tax-reference.client'
import { fetchTransportRoute } from '@/features/cotizaciones/queries/transport-routes.client'
import { useReturnTo } from '@/hooks/use-return-to'
import type { AppSettings } from '@/types/database'
import { engineOfficialDollar as engineOfficialDollarFor } from '@/features/configuracion/lib/quote-settings'
import {
  quoteRates,
  type ChinaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'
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
 * Motor del wizard China: estado, cálculo, MSRP/compra, guardado y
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
    ...chinaPricesFromPrefill(prefill),
    transport: prefill?.transport ?? 0,
    blue_dollar: prefill?.blue_dollar ?? defaults.blue_dollar,
    official_dollar: prefill?.official_dollar ?? defaults.official_dollar,
    policy_manual_usd: prefill?.policy_manual_usd ?? null,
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

  // Compra en China: el MSRP mientras está vinculada, o la fijada una vez
  // desvinculada. El MSRP (`fob_or_msrp`) es siempre la base de la póliza.
  const effectivePurchase = chinaPurchase(state)

  // En modo unificado el wizard declara un solo dólar (el paralelo): el motor
  // nunca ve el oficial que haya quedado tipeado en el XCell deshabilitado
  // (`china/components/quote/index.tsx`), para que su mensaje "no aplica en
  // modo unificado" sea cierto y no solo cosmético. La regla es la misma de
  // USA y Compra dealer: `engineOfficialDollar`.
  const engineOfficialDollar = engineOfficialDollarFor(exchangeMode, state)

  const computed = useMemo(
    () =>
      computeChinaQuote({
        ...state,
        official_dollar: engineOfficialDollar,
      }),
    [state, engineOfficialDollar],
  )

  // Escribe el MSRP (la base de la póliza): vinculada, la compra lo sigue; si
  // está desvinculada, solo cambia el MSRP.
  const setMsrp = useCallback(
    (v: number) => setState((prev) => withMsrp(prev, v)),
    [],
  )

  // Respuesta del modal de la celda MSRP. Se resuelve sobre el estado vigente
  // al aplicar, así «No» congela la compra que había en ese momento.
  const applyMsrp = useCallback(
    (v: number, affectsPurchase: boolean) =>
      setState((prev) =>
        affectsPurchase
          ? withMsrpLinkedPurchase(prev, v)
          : withMsrpFrozenPurchase(prev, v),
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
        purchase_china: null,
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
    // y los datos de la factura, que no son inputs del motor).
    const {
      title: _t,
      catalog_vehicle_id: _c,
      office_vehicle_id: _ov,
      kind: _k,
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
    void _in
    void _iu
    void _ia
    void _id
    // MSRP y compra viajan por separado (el servidor recalcula con los dos), y
    // el oficial va coaccionado (unificado): el mismo par que ya usa `computed`,
    // para que lo persistido no diverja de lo que se vio en pantalla.
    const engineInputs = {
      ...inputs,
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
    setMsrp,
    applyMsrp,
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
  }
}
