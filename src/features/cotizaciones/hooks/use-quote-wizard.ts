'use client'

import { useCallback, useState } from 'react'
import { saveQuote } from '@/features/cotizaciones/usa/actions/quotes'
import {
  createVehicleFromForm,
  fetchVehicleById,
} from '@/features/vehiculos/actions/vehicle-crud'
import type { VehicleFormDefaults } from '@/features/vehiculos/components/subs/vehicle-form-cards'
import { toQuoteInputs } from '../usa/utils'
import type { ImportedPayload } from '../usa/components/quote/vehicle-section/vehicle-quick-find'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type {
  LinkedVehicle,
  WizardState,
  WizardDefaults,
  WizardUpdate,
} from '../usa/types'

/* ───────────── Selección / creación / edición del vehículo ──────────────
 *
 * El scraping desde Copart (pegar URL/lote e importar) vive ahora en el modal
 * de crear vehículo (`ScrapedVehicleModal`) sobre `useScrapingStore`. Este hook
 * solo maneja: vincular un vehículo elegido en la lista, y los modales de crear
 * (alta diferida) / editar el vehículo vinculado.
 */

export function useVehicleSearch({
  state,
  update,
}: {
  state: WizardState
  update: WizardUpdate
}) {
  const [showManualModal, setShowManualModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [editDefaults, setEditDefaults] = useState<VehicleFormDefaults | null>(
    null,
  )
  // Datos importados de Copart pendientes de confirmar (abre el modal de crear
  // en modo "confirmar importado"); null = alta manual.
  const [importPayload, setImportPayload] = useState<ImportedPayload | null>(
    null,
  )

  const handleSelectVehicle = useCallback(
    (vehicle: LinkedVehicle) => {
      update({
        title: vehicle.name,
        linkedVehicle: vehicle,
        lotOrUrl: vehicle.lot,
      })
    },
    [update],
  )

  const handleOpenManual = useCallback(() => {
    setImportPayload(null)
    setShowManualModal(true)
  }, [])

  // Abre el modal de crear con datos ya importados de Copart (confirmación).
  const handleOpenImported = useCallback((payload: ImportedPayload) => {
    setImportPayload(payload)
    setShowManualModal(true)
  }, [])

  const handleUnlinkVehicle = useCallback(() => {
    update({ linkedVehicle: null, lotOrUrl: '' })
  }, [update])

  const handleEditVehicle = useCallback(async () => {
    if (!state.linkedVehicle) {
      return
    }
    if (!state.linkedVehicle.id) {
      // Vehículo pendiente (aún sin id) — edita sobre sus campos guardados.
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

  const handleManualSave = useCallback(
    (vehicle: LinkedVehicle) => {
      update({ linkedVehicle: vehicle })
      setShowManualModal(false)
      setImportPayload(null)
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

  const closeManualModal = useCallback(() => {
    setShowManualModal(false)
    setImportPayload(null)
  }, [])
  const closeEditModal = useCallback(() => {
    setShowEditModal(false)
    setEditDefaults(null)
  }, [])

  return {
    handleSelectVehicle,
    handleOpenManual,
    handleOpenImported,
    importPayload,
    handleUnlinkVehicle,
    handleEditVehicle,
    showManualModal,
    showEditModal,
    editDefaults,
    handleManualSave,
    handleEditSave,
    handleIgnoreIncomplete,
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
