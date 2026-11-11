'use client'

import { useCallback, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  saveQuote,
  updateQuote,
} from '@/features/cotizaciones/usa/actions/quotes'
import { uploadQuoteAttachment } from '@/features/cotizaciones/queries/quote-attachments.client'
import {
  fetchVehicleById,
  getVehicleForScrapeUpdate,
} from '@/features/vehiculos/actions/vehicle-crud'
import { useReturnTo } from '@/hooks/use-return-to'
import { toastError } from '@/lib/toast-error'
import type { VehicleFormDefaults } from '@/features/vehiculos/components/vehicle-form/types'
import { toQuoteInputs } from '../usa/utils'
import type { ImportedPayload } from '../usa/components/quote/vehicle-section/vehicle-quick-find'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type {
  LinkedVehicle,
  PendingAttachment,
  WizardState,
  WizardDefaults,
  WizardUpdate,
} from '../usa/types'

/* ───────────── Selección / creación / edición del vehículo ──────────────
 *
 * El scraping desde Copart (pegar URL/lote e importar) vive ahora en el modal
 * de crear vehículo (`ScrapedVehicleModal`) sobre `useScrapingStore`. Este hook
 * solo maneja: vincular un vehículo elegido en la lista, y los modales de crear
 * (persiste en la BD al guardar el modal) / editar el vehículo vinculado.
 */

export function useVehicleSearch({
  state,
  update,
  autoOpenManual,
}: {
  state: WizardState
  update: WizardUpdate
  /** Deep-link desde `/vehiculos?origen=usa`: abre el modal de alta manual ya montado. */
  autoOpenManual?: boolean | undefined
}) {
  const [showManualModal, setShowManualModal] = useState(() => !!autoOpenManual)
  const [showEditModal, setShowEditModal] = useState(false)
  const [editDefaults, setEditDefaults] = useState<VehicleFormDefaults | null>(
    null,
  )
  // Datos importados de Copart pendientes de confirmar (abre el modal de crear
  // en modo "confirmar importado"); null = alta manual.
  const [importPayload, setImportPayload] = useState<ImportedPayload | null>(
    null,
  )
  // Texto tecleado/pegado que sembró el alta manual (lote o URL, tal cual) —
  // lo que `QuoteModals` usa para prellenar lote/source_url cuando no hay
  // `importPayload` (alta manual, sin scraping).
  const [manualSeed, setManualSeed] = useState('')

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

  const handleOpenManual = useCallback((raw: string) => {
    setImportPayload(null)
    setManualSeed(raw)
    setShowManualModal(true)
  }, [])

  // Abre el modal de crear con datos ya importados de Copart (confirmación). Si el scrape
  // ACTUALIZA un vehículo que ya existe, antes se lee lo guardado: el modal mezcla el scrape
  // sobre eso (`lib/scrape-merge.ts`). Sin poder leerlo no se abre: el formulario nacería del
  // scrape solo y el guardado borraría todo lo que apibara no trae.
  const handleOpenImported = useCallback(async (payload: ImportedPayload) => {
    if (payload.vehicleId) {
      const res = await getVehicleForScrapeUpdate(payload.vehicleId)
      if ('error' in res) {
        toastError(res.error)
        return
      }
      setImportPayload({
        ...payload,
        stored: res.stored,
        phaseLock: res.phaseLock,
      })
    } else {
      setImportPayload(payload)
    }
    setShowManualModal(true)
  }, [])

  const handleUnlinkVehicle = useCallback(() => {
    update({ linkedVehicle: null, lotOrUrl: '' })
  }, [update])

  const handleEditVehicle = useCallback(async () => {
    if (!state.linkedVehicle?.id) {
      return
    }
    const res = await fetchVehicleById(state.linkedVehicle.id)
    if (res.error) {
      // Antes volvía sin decir nada y el lápiz parecía muerto.
      toastError(res.error)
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
      setManualSeed('')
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
    setManualSeed('')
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
    manualSeed,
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

/**
 * Guarda la cotización y, recién con el id nuevo, sube los adjuntos que el
 * wizard retuvo en memoria. El orden importa: subir antes de crear dejaría
 * archivos huérfanos en Storage si el usuario cancela.
 */
export function useQuoteSave(
  state: WizardState,
  quoteMeta: {
    exchangeMode: ExchangeMode
    showBob: boolean
    /**
     * La versión de fórmula con la que el CLIENTE calculó. Viaja con la
     * cotización para que el servidor la valide y la persista, en vez de
     * resolver por su cuenta la vigente: si alguien publica la N+1 mientras el
     * asesor completa el wizard, lo guardado tiene que decir con cuál se hizo
     * el preview. `null` = se está editando una cotización anterior al
     * versionado, y se queda en `null`.
     */
    formulaVersionId: string | null
  },
  pendingAttachments: PendingAttachment[],
  /** Si viene, se EDITA esa cotización en vez de crear una nueva. */
  editQuoteId?: string | undefined,
) {
  const router = useRouter()
  const returnTo = useReturnTo()
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const handleSave = useCallback(async () => {
    setSaving(true)
    setSaveError(null)

    const vehicleId = state.linkedVehicle?.id ?? null

    const referenceUrl =
      !state.linkedVehicle && state.lotOrUrl.includes('://')
        ? state.lotOrUrl
        : null

    const links = {
      vehicle_id: vehicleId,
      office_vehicle_id: state.officeVehicleId,
      lead_id: state.leadId || null,
      vehicle_type: state.vehicleType,
      // Con USA → Chile la columna va en 0; el valor tabla queda en el snapshot.
      table_value_input: state.fob_or_msrp,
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
      formula_version_id: quoteMeta.formulaVersionId,
    }

    const inputs = toQuoteInputs(state, quoteMeta.exchangeMode)

    // ── Editar ────────────────────────────────────────────────────────────
    // Sale por acá: los adjuntos de una cotización que ya existe se gestionan
    // desde su propia pestaña del drawer, no desde el wizard.
    if (editQuoteId) {
      const upd = await updateQuote(editQuoteId, inputs, links).catch(
        (e: unknown) => ({
          ok: undefined,
          error: e instanceof Error ? e.message : 'Error al guardar.',
        }),
      )
      if (upd.error != null) {
        setSaveError(upd.error)
        setSaving(false)
        return
      }
      toast.success('Cotización actualizada.')
      router.push(returnTo ?? `/cotizaciones?quote=${editQuoteId}`)
      return
    }

    // ── Crear ─────────────────────────────────────────────────────────────
    const res = await saveQuote(inputs, links).catch((e: unknown) => ({
      id: undefined,
      error: e instanceof Error ? e.message : 'Error al guardar.',
    }))

    if (res.error != null || !res.id) {
      // Sin cotización no se subió nada: no queda basura en Storage.
      setSaveError(res.error ?? 'No se pudo guardar la cotización.')
      setSaving(false)
      return
    }

    const quoteId = res.id

    // En serie y no en paralelo: son pocos archivos y así el conteo de fallos
    // es determinista.
    let failed = 0
    for (const attachment of pendingAttachments) {
      const up = await uploadQuoteAttachment({
        quoteId,
        file: attachment.file,
        kind: attachment.kind,
      }).catch(() => ({ error: 'Error al subir el adjunto.' }))
      if (up.error) {
        failed += 1
      }
    }

    // La cotización ya existe y es válida: nunca se revierte por un adjunto.
    // Se avisa y se aterriza en su pestaña de adjuntos para reintentar ahí.
    //
    // Este es el único caso donde el destino le gana a `returnTo`: devolver al
    // usuario a la ficha del lead escondería los archivos que faltan por subir.
    if (failed > 0) {
      toast.error(
        `La cotización se creó, pero ${failed} de ${pendingAttachments.length} archivo(s) no se subieron. Adjúntalos desde el detalle.`,
      )
      router.push(`/cotizaciones?quote=${quoteId}&qtab=adjuntos`)
      return
    }

    // `saving` sigue activo hasta la navegación para no permitir un segundo
    // guardado (crearía una cotización duplicada).
    router.push(returnTo ?? `/cotizaciones?quote=${quoteId}&qtab=adjuntos`)
  }, [state, quoteMeta, pendingAttachments, router, returnTo, editQuoteId])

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
