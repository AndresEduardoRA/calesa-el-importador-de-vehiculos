'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { engineOfficialDollar } from '@/features/configuracion/lib/quote-settings'
import {
  computeDealerQuote,
  dealerContainerDefaults,
  dealerInputsOf,
  dealerPairError,
  dealerQuoteError,
  defaultDealerInputs,
  defaultDealerPairInputs,
  effectiveDealerInputs,
  resolveDealerPairInputs,
  type DealerContainer,
  type DealerLinks,
  type DealerPairInputs,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import {
  saveDealerQuotePair,
  updateDealerQuote,
  updateDealerQuotePair,
} from '@/features/cotizaciones/dealer/actions'
import { dealerVehicleTypeChange } from '@/features/cotizaciones/dealer/lib/dealer-vehicle-type'
import {
  dealerArrivingTypePatch,
  dealerPriceConditionChange,
  dealerVehicleSelection,
  dealerVehicleUnlink,
} from '@/features/cotizaciones/dealer/lib/dealer-vehicle-selection'
import type { DealerPriceCondition } from '@/features/catalogo/lib/dealer-prices'
import { fetchDealerVehicleById } from '@/features/catalogo/queries/dealer-vehicles.client'
import type { DealerVehicleRow } from '@/features/catalogo/types'
import type { DepreciationTables } from '@/features/cotizaciones/depreciation'
import { buildDealerCardContext } from '@/features/cotizaciones/lib/card-context/dealer'
import type { VehicleType } from '@/features/cotizaciones/usa/types'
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
 * vive en `DealerQuote`. Calco de `use-office-quote.ts`, sin vehículo de
 * inventario, sin invoice y sin `kind`: es siempre preventa. Sí puede vincular
 * una ficha del catálogo dealer (`selectDealerVehicle` / `unlinkDealerVehicle`):
 * elegirla pisa título y «Precio del dealer» (docs/catalogo-dealer.md §4).
 *
 * Tres modos, que salen de `editQuoteId` y del prefill (docs/dealer-pareja.md §3):
 * - **pareja nueva** (sin `editQuoteId`): las dos versiones, 20 y 40 pies, a la vez;
 *   se guardan con un solo insert (`saveDealerQuotePair`);
 * - **pareja existente** (`prefill.pair`): las mismas dos versiones, que se guardan
 *   juntas con control de concurrencia (`updateDealerQuotePair`);
 * - **suelta** (`editQuoteId` sin `prefill.pair`): una dealer anterior a la
 *   pareja, con su selector de contenedor (`updateDealerQuote`).
 * `state.container === null` es la pareja; un valor, la suelta.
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
  depreciation,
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
  /** Las tablas de depreciación, para trasladar el factor DP entre Moto y el resto. */
  depreciation: DepreciationTables
}) {
  const rates = useMemo(() => quoteRates(settings), [settings])
  const router = useRouter()
  const returnTo = useReturnTo()

  const pairRef = prefill?.pair
  // Una dealer suelta sólo existe al editarla; recotizar o crear siempre es pareja.
  const looseContainer: DealerContainer | null =
    editQuoteId != null && pairRef == null ? (prefill?.container ?? 20) : null

  // Los montos del prefill (recotizar o editar) pisan a los defaults de la
  // fórmula; lo que no trae, el default de la fórmula.
  const [state, setState] = useState<DealerState>(() => {
    const resolved = resolveDealerPairInputs(formula, rates, prefill?.inputs)
    // Un tipo que llega sin sus montos (el «Cotizar» de una ficha) pasa por la
    // regla de la pill desde los defaults de la fórmula: no se duplica en el parseo.
    const def = defaultDealerPairInputs(formula, rates)
    const arriving = dealerArrivingTypePatch(
      def,
      {
        vehicle_type: prefill?.inputs?.vehicle_type,
        documentation: prefill?.inputs?.documentation,
        gasoline_dp_factor: prefill?.inputs?.gasoline_dp_factor,
      },
      {
        depreciation,
        documentationDefault: def.documentation,
        hybridExportDefaults: {
          20: formula.quote_dealer_hybrid_export_20,
          40: formula.quote_dealer_hybrid_export_40,
        },
      },
    )
    return {
      ...resolved,
      ...arriving,
      title: prefill?.title ?? '',
      dealer_vehicle_id: prefill?.dealer_vehicle_id ?? null,
      // La guardada (o la del «Cotizar» de la ficha): montar nunca la recalcula.
      dealer_price_condition: prefill?.dealer_vehicle_id
        ? (prefill.dealer_price_condition ?? null)
        : null,
      destination: prefill?.destination ?? null,
      container: looseContainer,
    }
  })

  // La cotización que se abrió era USA → Chile. Las de antes de guardar el valor
  // tabla en el snapshot reabren con valor tabla 0: al pasarla a otro tipo, avisa
  // (en lugar de la leyenda de siempre, no además de ella).
  const [startedAsUsaChile] = useState(
    () => prefill?.inputs?.vehicle_type === 'usa_chile',
  )
  const tableValueMissingFromChile =
    startedAsUsaChile &&
    state.vehicle_type !== 'usa_chile' &&
    state.table_value === 0

  // Lo compartido (no depende del contenedor) y, aparte, lo que cada contenedor
  // trae por defecto. Los defaults contra los que el XCell pinta el anillo
  // «modificado».
  const defaults = useMemo(
    () => defaultDealerInputs(formula, rates, 20),
    [formula, rates],
  )
  const containerDefaults = useMemo(
    () => ({
      20: dealerContainerDefaults(formula, 20),
      40: dealerContainerDefaults(formula, 40),
    }),
    [formula],
  )

  const update = useCallback(
    (u: Partial<DealerState>) =>
      setState((prev) => {
        // Editar a mano cualquiera de las dos celdas de transporte borra el
        // destino (§4): sólo se muestra mientras los montos son los de esa fila.
        // Elegir un destino manda `destination` en el mismo cambio y lo conserva.
        const touchesTransport =
          u.transport_20 !== undefined || u.transport_40 !== undefined
        return {
          ...prev,
          ...u,
          ...(touchesTransport && !('destination' in u)
            ? { destination: null }
            : {}),
        }
      }),
    [],
  )

  /** Sólo la suelta: cambiar de contenedor repone transporte y export híbrido a
   * los del contenedor nuevo (son dos bloques distintos en el Excel). Con el
   * switch apagado sigue apagado. */
  const setContainer = useCallback(
    (container: DealerContainer) => {
      setState((prev) => {
        const off = prev.vehicle_type !== 'hybrid'
        return {
          ...prev,
          container,
          transport_20: containerDefaults[20].transport,
          transport_40: containerDefaults[40].transport,
          hybrid_export_20: off
            ? null
            : containerDefaults[20].hybrid_export_cost,
          hybrid_export_40: off
            ? null
            : containerDefaults[40].hybrid_export_cost,
        }
      })
    },
    [containerDefaults],
  )

  /** Elegir una pill de tipo de vehículo (`dealerVehicleTypeChange`): el tipo
   * decide el export híbrido, que es UNO para la pareja (§5) —Híbrido / Eléctrico,
   * cada celda con el valor de su contenedor; cualquier otro, las dos versiones
   * sin export—, además de la documentación y el factor DP. */
  const typeChangeContext = useMemo(
    () => ({
      depreciation,
      documentationDefault: defaults.documentation,
      hybridExportDefaults: {
        20: containerDefaults[20].hybrid_export_cost,
        40: containerDefaults[40].hybrid_export_cost,
      },
    }),
    [depreciation, defaults.documentation, containerDefaults],
  )

  // El tipo que la ficha propone al editar una guardada (el aviso de §4.2). Se
  // apaga al elegir una pill —a mano ya se decidió—, al aplicarlo y al soltar la ficha.
  const [typeOffer, setTypeOffer] = useState<VehicleType | null>(null)

  const setVehicleType = useCallback(
    (next: VehicleType) => {
      setTypeOffer(null)
      setState((prev) => ({
        ...prev,
        ...dealerVehicleTypeChange(prev, next, typeChangeContext),
      }))
    },
    [typeChangeContext],
  )

  /** Lo que edita el cotizador sin lo que es sólo de pantalla (título, destino,
   * contenedor de la suelta): la entrada de las actions y del motor.
   *
   * En `unified` el motor ve el oficial = paralelo (`engineOfficialDollar`): de
   * este objeto salen el motor, la tarjeta y los tres caminos de guardado, así
   * que lo que se ve es lo que se guarda y las dos filas de la pareja 20/40
   * comparten el mismo `official_dollar`. `state` no se muta. */
  const pairInputs: DealerPairInputs = useMemo(() => {
    const {
      title: _title,
      dealer_vehicle_id: _dealerVehicleId,
      dealer_price_condition: _priceCondition,
      destination: _destination,
      container: _container,
      ...engine
    } = state
    return {
      ...engine,
      official_dollar: engineOfficialDollar(exchangeMode, engine),
    }
  }, [state, exchangeMode])

  const computedByContainer = useMemo(
    () => ({
      20: computeDealerQuote(dealerInputsOf(pairInputs, 20)),
      40: computeDealerQuote(dealerInputsOf(pairInputs, 40)),
    }),
    [pairInputs],
  )
  // Fees, transferencia y póliza no dependen del contenedor: para lo compartido
  // da igual cuál; la suelta lee el suyo.
  const computed = computedByContainer[state.container ?? 20]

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

  /** El contexto de la tarjeta de un contenedor; sólo se arma con la vista previa abierta. */
  function cardContextOf(container: DealerContainer) {
    // Lo que el tipo de vehículo deja entrar: la tarjeta muestra lo mismo que se guarda.
    const inputs = effectiveDealerInputs(dealerInputsOf(pairInputs, container))
    const c = computedByContainer[container]
    return buildDealerCardContext({
      date: new Date().toLocaleDateString('es-BO', {
        timeZone: 'America/La_Paz',
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      title: (state.title || '‎').toUpperCase(),
      asesor,
      container,
      dealerPrice: inputs.dealer_price,
      fees: c.fees,
      transferPercent: inputs.transfer_percent,
      transferUsa: c.transfer,
      crane: inputs.crane,
      transport: inputs.transport,
      vehicleType: inputs.vehicle_type,
      hybridExportCost: c.hybrid_export,
      commission: inputs.commission,
      documentation: inputs.documentation,
      nationalization: c.nationalization_usd,
      blueDollar: inputs.blue_dollar,
      officialDollar: inputs.official_dollar,
      totalUsdBlue: c.total_usd_blue,
      totalUsdNominal: c.total_usd,
      totalBob: c.total_bob,
      exchangeMode,
      showBob,
      hideCurrency,
    })
  }

  const [selectedLead, setSelectedLead] = useState<SelectedLead>(
    prefill?.lead ?? null,
  )
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  // Alguien guardó la pareja mientras se editaba (PT409): «Guardar» queda
  // deshabilitado hasta recargar, porque guardar de nuevo pisaría lo del otro.
  const [conflict, setConflict] = useState(false)

  // ── La ficha del catálogo dealer vinculada ──────────────────────────────
  // Es estado propio, no un `find` sobre la lista: la lista pagina con cursor, así
  // que la ficha puede no estar en lo cargado — o venir de la URL sin haberse
  // listado nunca. Montar sólo la LEE para dibujar el botón (un pedido); los valores
  // (título, precio, tipo) ya vienen en el prefill.
  const [selectedVehicle, setSelectedVehicle] =
    useState<DealerVehicleRow | null>(null)
  // El vínculo está puesto y la lectura volvió vacía (la RLS la esconde, o un id
  // viejo): «Vehículo no disponible». Hoy inalcanzable con una ficha real —la FK es
  // `RESTRICT` y la lectura abierta—; un id inventado sí lo muestra.
  const [linkedVehicleHidden, setLinkedVehicleHidden] = useState(false)
  // La lectura FALLÓ: no es lo mismo que «no existe» (`escala.md` §2).
  const [linkedVehicleFailed, setLinkedVehicleFailed] = useState(false)
  // «Precio del dealer» viene de la ficha: punto «sugerido» hasta que se toque.
  const [priceSuggested, setPriceSuggested] = useState(false)

  const prefillVehicleId = prefill?.dealer_vehicle_id ?? null
  useEffect(() => {
    if (!prefillVehicleId) {
      return
    }
    let active = true
    fetchDealerVehicleById(prefillVehicleId)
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
      .catch(() => {
        if (active) {
          setLinkedVehicleFailed(true)
        }
      })
    return () => {
      active = false
    }
  }, [prefillVehicleId])

  /**
   * Elegir una ficha: `dealerVehicleSelection` decide qué pisa y qué sugiere. Con los
   * dos precios, `condition` es la que eligió el asesor en el drawer (D5); con uno,
   * no importa: entra ese.
   */
  const selectDealerVehicle = useCallback(
    (v: DealerVehicleRow, condition?: DealerPriceCondition) => {
      const picked = dealerVehicleSelection(state, v, {
        ...typeChangeContext,
        editing: editQuoteId != null,
        condition,
      })
      setSelectedVehicle(v)
      setLinkedVehicleHidden(false)
      setLinkedVehicleFailed(false)
      setState((prev) => ({ ...prev, ...picked.patch }))
      if (picked.priceSuggested !== null) {
        setPriceSuggested(picked.priceSuggested)
      }
      setTypeOffer(picked.typeOffer)
    },
    [state, typeChangeContext, editQuoteId],
  )

  /**
   * Cambiar entre nuevo y usado con la ficha vinculada (el control bajo «Precio del
   * dealer»): pisa el precio con el de la ficha y lo deja «sugerido», también al
   * editar —es una elección del asesor, como volver a elegir—. Título y tipo, no.
   */
  const setDealerPriceCondition = useCallback(
    (condition: DealerPriceCondition) => {
      if (!selectedVehicle || condition === state.dealer_price_condition) {
        return
      }
      const changed = dealerPriceConditionChange(selectedVehicle, condition)
      if (!changed) {
        return
      }
      setState((prev) => ({ ...prev, ...changed.patch }))
      setPriceSuggested(true)
    },
    [selectedVehicle, state.dealer_price_condition],
  )

  /** Soltar la ficha: el vínculo y su condición. Título, precio y tipo se quedan. */
  const unlinkDealerVehicle = useCallback(() => {
    const unlinked = dealerVehicleUnlink()
    setSelectedVehicle(null)
    setLinkedVehicleHidden(false)
    setLinkedVehicleFailed(false)
    setState((prev) => ({ ...prev, ...unlinked.patch }))
    setPriceSuggested(false)
    setTypeOffer(null)
  }, [])

  /** Aplicar el tipo que el aviso ofrece: recién ahí corre la regla de la pill. */
  const applyTypeOffer = useCallback(() => {
    if (typeOffer !== null) {
      setVehicleType(typeOffer)
    }
  }, [typeOffer, setVehicleType])

  /** «Ahora no» del aviso de tipo: la cotización queda con el tipo que tenía. */
  const dismissTypeOffer = useCallback(() => setTypeOffer(null), [])

  /** Tocar la celda «Precio del dealer» apaga el punto «sugerido». La condición
   * (nuevo / usado) se queda: es la que eligió el asesor. */
  const setDealerPrice = useCallback(
    (v: number) => {
      update({ dealer_price: v })
      setPriceSuggested(false)
    },
    [update],
  )

  /**
   * Refresca la ficha del botón tras editarla desde el ✎, sin tocar `state`: el
   * título y el precio de la cotización son independientes de los de la ficha
   * (§4.6). No hace nada si el id editado no es el vinculado (p. ej. se acaba de
   * crear otra).
   */
  const refreshSelectedVehicle = useCallback(
    (id: string) => {
      if (id !== state.dealer_vehicle_id) {
        return
      }
      fetchDealerVehicleById(id)
        .then((v) => {
          if (v) {
            setSelectedVehicle(v)
          }
        })
        .catch(() => {})
    },
    [state.dealer_vehicle_id],
  )

  const links: DealerLinks = {
    lead_id: selectedLead?.id ?? null,
    title: state.title.trim() || null,
    dealer_vehicle_id: state.dealer_vehicle_id,
    dealer_price_condition: state.dealer_price_condition,
    exchange_mode: exchangeMode,
    show_bob: showBob,
    formula_version_id: formulaVersionId,
  }

  async function handleSave() {
    // La misma validación que corre el servidor, para avisar sin ida y vuelta.
    const invalid =
      state.container === null
        ? dealerPairError(pairInputs, links, state.destination)
        : dealerQuoteError(dealerInputsOf(pairInputs, state.container), links)
    if (invalid) {
      setSaveError(invalid)
      return
    }
    setSaving(true)
    setSaveError(null)

    const fail = (e: unknown) => ({
      error: e instanceof Error ? e.message : 'Error al guardar.',
    })
    const res =
      state.container !== null && editQuoteId
        ? await updateDealerQuote(
            editQuoteId,
            dealerInputsOf(pairInputs, state.container),
            links,
          ).catch(fail)
        : pairRef
          ? await updateDealerQuotePair(
              pairRef.id,
              pairRef.updatedAt,
              pairInputs,
              links,
              state.destination,
            ).catch(fail)
          : await saveDealerQuotePair(
              pairInputs,
              links,
              state.destination,
            ).catch(fail)

    if (res.error != null) {
      setSaveError(res.error)
      setConflict('conflict' in res && res.conflict === true)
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

  /** «Recargar» tras un conflicto: vuelve a leer la pareja y el cotizador se
   * remonta con ella (su `key` lleva el `updated_at`). Es el camino de error
   * que NO revalidó (caso (b) de CLAUDE.md: el éxito revalida y no refresca). */
  function reload() {
    router.refresh()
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
    containerDefaults,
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
  }
}
