'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { saveQuote } from '@/features/cotizaciones/usa/actions/quotes'
import { searchVehicles } from '@/features/vehiculos/actions/search'
import {
  createVehicleFromForm,
  fetchVehicleById,
  lookupVehicleByLot,
} from '@/features/vehiculos/actions/vehicle-crud'
import type { CopartScrapedData } from '@/features/vehiculos/actions/actions-copart'
import type { VehicleFormDefaults } from '@/features/vehiculos/components/subs/vehicle-form-cards'
import { useScrapingStore } from '@/features/cotizaciones/stores/scraping-store'
import { extractLot, toQuoteInputs } from '../usa/utils'
import { isAuctionUrl } from '../usa/utils/url'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type {
  LinkedVehicle,
  WizardState,
  WizardDefaults,
  WizardUpdate,
} from '../usa/types'

/* ── Helper: serialise scraped data → plain Record for pending storage ── */

function scrapedToFieldRecord(
  lot: string,
  data: CopartScrapedData,
  sourceUrl?: string,
): Record<string, string> {
  const s = (v: string | number | boolean | null | undefined) =>
    v != null ? String(v) : ''
  return {
    lot: data.lot ?? lot,
    name: s(data.name),
    year: s(data.year),
    color: s(data.color),
    transmission: s(data.transmission),
    mileage: s(data.mileage),
    location: s(data.location),
    engine_type: s(data.engine_type),
    cylinders: s(data.cylinders),
    drivetrain: s(data.drivetrain),
    fuel_type: s(data.fuel_type),
    has_key: s(data.has_key),
    title_code: s(data.title_code),
    run_and_drive: s(data.run_and_drive),
    buy_now_price: s(data.buy_now_price),
    estimated_retail_value: s(data.estimated_retail_value),
    primary_damage: s(data.primary_damage),
    secondary_damage: s(data.secondary_damage),
    vehicle_type: s(data.vehicle_type),
    body_style: s(data.body_style),
    image_url: s(data.images?.[0]),
    image_url_2: s(data.images?.[1]),
    image_url_3: s(data.images?.[2]),
    image_url_4: s(data.images?.[3]),
    image_url_5: s(data.images?.[4]),
    auction_date: s(data.auction_date),
    auction_end_at: s(data.auction_end_at),
    auction_note: '',
    sale_status: s(data.sale_status),
    yard_time_zone: s(data.yard_time_zone),
    // sale_flags (array) no cabe en el Record<string,string> de pendientes;
    // se precarga vacío y el usuario lo ajusta en el formulario.
    source_url: s(sourceUrl),
  }
}

/* ──────────────────── Búsqueda / scraping de vehículo ─────────────────── */

export function useVehicleSearch({
  state,
  update,
}: {
  state: WizardState
  update: WizardUpdate
}) {
  const scraping = useScrapingStore()

  const [searchResults, setSearchResults] = useState<LinkedVehicle[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [pendingAuctionUrl, setPendingAuctionUrl] = useState<string | null>(
    null,
  )

  const [showScrapedModal, setShowScrapedModal] = useState(false)
  const [showManualModal, setShowManualModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [editDefaults, setEditDefaults] = useState<VehicleFormDefaults | null>(
    null,
  )

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const scrapingDone =
    scraping.status === 'done' && scraping.data != null && !state.linkedVehicle

  // When images-only retry succeeds while a vehicle is already linked, merge the images in.
  const scrapingImagesUpdated =
    scraping.status === 'done' &&
    !scraping.imagesError &&
    !scraping.partial &&
    !!state.linkedVehicle &&
    (scraping.data?.images?.length ?? 0) > 0

  useEffect(() => {
    if (!scrapingImagesUpdated) {
      return
    }
    if (!state.linkedVehicle) {
      return
    }
    const images = scraping.data!.images!
    const updatedPending = { ...(state.linkedVehicle.pendingFields ?? {}) }
    images.slice(0, 5).forEach((url, i) => {
      updatedPending[i === 0 ? 'image_url' : `image_url_${i + 1}`] = url
    })
    update({
      linkedVehicle: {
        ...state.linkedVehicle,
        image_url: images[0] ?? null,
        vehicleIncomplete: false,
        pendingFields: updatedPending,
      },
    })
    scraping.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrapingImagesUpdated])

  // Cuando termina el scraping completo, vincula como pendiente (sin escribir a la BD).
  useEffect(() => {
    if (!scrapingDone) {
      return
    }

    const lot = extractLot(state.lotOrUrl)
    const sourceUrl = state.lotOrUrl.includes('://')
      ? state.lotOrUrl
      : undefined
    const data = scraping.data!

    const vehicleLot = data.lot ?? lot
    const pendingFields = scrapedToFieldRecord(vehicleLot, data, sourceUrl)
    const INCOMPLETE_KEYS = [
      'year',
      'mileage',
      'engine_type',
      'color',
      'transmission',
      'title_code',
      'run_and_drive',
    ] as const
    const vehicleIncomplete =
      scraping.partial === true ||
      INCOMPLETE_KEYS.some((k) => !pendingFields[k])
    const vehicle: LinkedVehicle = {
      lot: vehicleLot,
      name: data.name ?? vehicleLot,
      image_url: data.images?.[0] ?? null,
      pendingFields,
      pendingSourceUrl: sourceUrl,
      vehicleIncomplete,
    }
    update({
      linkedVehicle: vehicle,
      title: vehicle.name,
      lotOrUrl: vehicleLot,
    })
    scraping.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrapingDone])

  const runSearch = useCallback(async (query: string) => {
    setIsSearching(true)
    const { vehicles } = await searchVehicles(query)
    setSearchResults(vehicles as LinkedVehicle[])
    setIsSearching(false)
  }, [])

  const handleTitleChange = useCallback(
    (value: string) => {
      update({ title: value })
      if (searchTimer.current) {
        clearTimeout(searchTimer.current)
      }

      if (isAuctionUrl(value)) {
        update({ lotOrUrl: value, title: value })
        setSearchResults([])

        const lot = extractLot(value)
        if (/^\d{6,}$/.test(lot)) {
          setIsSearching(true)
          lookupVehicleByLot(lot).then(({ vehicle }) => {
            setIsSearching(false)
            if (vehicle) {
              update({
                linkedVehicle: vehicle,
                title: vehicle.name,
                lotOrUrl: vehicle.lot,
              })
              setPendingAuctionUrl(null)
            } else {
              setPendingAuctionUrl(value)
            }
          })
        } else {
          setIsSearching(false)
          setPendingAuctionUrl(value)
        }
        return
      }

      setPendingAuctionUrl(null)

      if (value.trim().length >= 2) {
        setIsSearching(true)
        searchTimer.current = setTimeout(() => runSearch(value.trim()), 300)
      } else {
        setSearchResults([])
        setIsSearching(false)
      }
    },
    [runSearch, update],
  )

  const handleSelectVehicle = useCallback(
    (vehicle: LinkedVehicle) => {
      update({
        title: vehicle.name,
        linkedVehicle: vehicle,
        lotOrUrl: vehicle.lot,
      })
      setSearchResults([])
      setPendingAuctionUrl(null)
    },
    [update],
  )

  const [lastScrapedUrl, setLastScrapedUrl] = useState<string | null>(null)

  const handleStartScraping = useCallback(() => {
    if (!pendingAuctionUrl) {
      return
    }
    setLastScrapedUrl(pendingAuctionUrl)
    setPendingAuctionUrl(null)
    scraping.startScraping(pendingAuctionUrl)
  }, [pendingAuctionUrl, scraping])

  const handleStartScrapingLot = useCallback(
    (url: string) => {
      setLastScrapedUrl(url)
      update({ lotOrUrl: url, title: url })
      scraping.startScraping(url)
    },
    [scraping, update],
  )

  const handleRetryAll = useCallback(() => {
    if (!lastScrapedUrl) {
      return
    }
    scraping.startScraping(lastScrapedUrl)
  }, [lastScrapedUrl, scraping])

  const handleRetryInfo = useCallback(() => {
    if (!lastScrapedUrl) {
      return
    }
    scraping.scrapeInfoOnly(lastScrapedUrl)
  }, [lastScrapedUrl, scraping])

  const handleRetryImages = useCallback(() => {
    const lot = lastScrapedUrl
      ? (lastScrapedUrl.match(/\/lot\/(\d{6,})/)?.[1] ??
        lastScrapedUrl.match(/\d{6,}/)?.[0] ??
        '')
      : (state.linkedVehicle?.lot ?? '')
    if (!lot) {
      return
    }
    scraping.scrapeImagesOnly(lot)
  }, [lastScrapedUrl, scraping, state.linkedVehicle?.lot])

  const handleOpenManual = useCallback(() => {
    setPendingAuctionUrl(null)
    setShowManualModal(true)
  }, [])

  const handleUnlinkVehicle = useCallback(() => {
    update({ linkedVehicle: null, lotOrUrl: '' })
  }, [update])

  const handleSaveTitleOnly = useCallback(() => {
    update({ linkedVehicle: null })
  }, [update])

  const handleEditVehicle = useCallback(async () => {
    if (!state.linkedVehicle) {
      return
    }
    if (!state.linkedVehicle.id) {
      // Pending vehicle — use stored fields as edit defaults.
      setEditDefaults(
        (state.linkedVehicle.pendingFields ?? {}) as VehicleFormDefaults,
      )
      setShowEditModal(true)
      return
    }
    const res = await fetchVehicleById(state.linkedVehicle.id)
    if (res.error) {
      return
    }
    setEditDefaults(res as VehicleFormDefaults)
    setShowEditModal(true)
  }, [state.linkedVehicle])

  const handleScrapedSave = useCallback(
    (vehicle: LinkedVehicle) => {
      update({ linkedVehicle: vehicle })
      setShowScrapedModal(false)
      scraping.reset()
    },
    [scraping, update],
  )

  const handleManualSave = useCallback(
    (vehicle: LinkedVehicle) => {
      update({ linkedVehicle: vehicle })
      setShowManualModal(false)
    },
    [update],
  )

  const handleEditSave = useCallback(
    (vehicle: LinkedVehicle) => {
      update({
        linkedVehicle: { ...vehicle, vehicleIncomplete: false },
        title:
          state.title === state.linkedVehicle?.name
            ? vehicle.name
            : state.title,
      })
      setShowEditModal(false)
      setEditDefaults(null)
    },
    [state.linkedVehicle?.name, state.title, update],
  )

  const handleIgnoreIncomplete = useCallback(() => {
    if (!state.linkedVehicle) {
      return
    }
    update({
      linkedVehicle: { ...state.linkedVehicle, vehicleIncomplete: false },
    })
    setShowEditModal(false)
    setEditDefaults(null)
  }, [state.linkedVehicle, update])

  const openScrapedModal = useCallback(() => setShowScrapedModal(true), [])
  const closeScrapedModal = useCallback(() => setShowScrapedModal(false), [])
  const closeManualModal = useCallback(() => setShowManualModal(false), [])
  const closeEditModal = useCallback(() => {
    setShowEditModal(false)
    setEditDefaults(null)
  }, [])

  return {
    // Sección de vehículo / búsqueda
    searchResults,
    isSearching,
    pendingAuctionUrl,
    scrapingDone,
    scrapingStatus: scraping.status,
    scrapingError: scraping.errorMessage,
    scrapingPartial: scraping.partial,
    handleTitleChange,
    handleSelectVehicle,
    handleStartScraping,
    handleStartScrapingLot,
    handleRetryAll,
    handleRetryInfo,
    handleRetryImages,
    handleOpenManual,
    handleUnlinkVehicle,
    handleSaveTitleOnly,
    handleEditVehicle,
    handleIgnoreIncomplete,
    openScrapedModal,

    // Estado y handlers de modales
    scrapingData: scraping.data,
    showScrapedModal,
    showManualModal,
    showEditModal,
    editDefaults,
    handleScrapedSave,
    handleManualSave,
    handleEditSave,
    closeScrapedModal,
    closeManualModal,
    closeEditModal,
  }
}

/* ───────────────────────────── Guardado ──────────────────────────────── */

export function useQuoteSave(
  state: WizardState,
  quoteMeta: { exchangeMode: ExchangeMode; showBob: boolean },
) {
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const handleSave = useCallback(async () => {
    setSaving(true)
    setSaveError(null)

    let vehicleId = state.linkedVehicle?.id ?? null

    // Si el vehículo es pendiente (no tiene id aún), crearlo ahora.
    if (
      state.linkedVehicle &&
      !vehicleId &&
      state.linkedVehicle.pendingFields
    ) {
      const fd = new FormData()
      for (const [k, v] of Object.entries(state.linkedVehicle.pendingFields)) {
        if (v) {
          fd.append(k, v)
        }
      }
      const res = await createVehicleFromForm(
        fd,
        state.linkedVehicle.pendingSourceUrl,
      )
      if (res.error || !res.id) {
        setSaveError(res.error ?? 'Error al crear el vehículo.')
        setSaving(false)
        return
      }
      vehicleId = res.id
    }

    const referenceUrl =
      !state.linkedVehicle && state.lotOrUrl.includes('://')
        ? state.lotOrUrl
        : null

    const res = await saveQuote(toQuoteInputs(state), {
      vehicle_id: vehicleId,
      lead_id: state.leadId || null,
      vehicle_type: state.vehicleType,
      reference_url: referenceUrl,
      kind: state.kind,
      invoice_number:
        state.kind === 'final' && state.invoice_number
          ? state.invoice_number
          : null,
      invoice_url:
        state.kind === 'final' && state.invoice_url ? state.invoice_url : null,
      invoice_amount_usd:
        state.kind === 'final' ? (state.invoice_amount_usd ?? null) : null,
      invoice_date:
        state.kind === 'final' && state.invoice_date
          ? state.invoice_date
          : null,
      title: state.title || null,
      show_participation_guarantee: state.showParticipationGuarantee,
      exchange_mode: quoteMeta.exchangeMode,
      show_bob: quoteMeta.showBob,
    }).catch((e: unknown) => {
      // Let the redirect propagate so navigation actually happens.
      if (e instanceof Error && e.message === 'NEXT_REDIRECT') {
        throw e
      }
      setSaveError(e instanceof Error ? e.message : 'Error al guardar.')
      return undefined
    })

    // On success saveQuote redirects (throws NEXT_REDIRECT above); reaching here
    // with a value means an error was returned instead of redirecting.
    if (res?.error) {
      setSaveError(res.error)
    }

    setSaving(false)
  }, [state, quoteMeta])

  return { saving, saveError, handleSave }
}

/* ────────────────────────── Configuración avanzada ───────────────────── */

export function useAdvancedConfig({
  state,
  defaults,
  update,
  showPolicy,
}: {
  state: WizardState
  defaults: WizardDefaults
  update: WizardUpdate
  showPolicy: boolean
}) {
  const advancedModified =
    state.flete !== defaults.flete ||
    state.sure_percent !== defaults.sure_percent ||
    state.gto_pto !== defaults.gto_pto ||
    state.gto_garage !== defaults.gto_garage ||
    state.utility !== defaults.utility ||
    (showPolicy &&
      (state.policy_garage_invoice !== defaults.policy_garage_invoice ||
        state.policy_agencia !== defaults.policy_agencia ||
        state.policy_gas_and_sao !== defaults.policy_gas_and_sao ||
        state.policy_sales_invoice !== defaults.policy_sales_invoice ||
        state.policy_storage !== defaults.policy_storage))

  const resetAdvanced = useCallback(() => {
    update({
      flete: defaults.flete,
      sure_percent: defaults.sure_percent,
      gto_pto: defaults.gto_pto,
      gto_garage: defaults.gto_garage,
      utility: defaults.utility,
      ga_percent: defaults.ga_percent,
      ice_percent: defaults.ice_percent,
      iva_percent: defaults.iva_percent,
      policy_garage_invoice: defaults.policy_garage_invoice,
      policy_agencia: defaults.policy_agencia,
      policy_gas_and_sao: defaults.policy_gas_and_sao,
      policy_sales_invoice: defaults.policy_sales_invoice,
      policy_storage: defaults.policy_storage,
    })
  }, [defaults, update])

  return { advancedModified, resetAdvanced }
}
