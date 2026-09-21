'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useLive } from '@/features/live/components/live-provider'
import {
  computeOfficeQuote,
  defaultOfficeInputs,
  officeDisplayBob,
  officeDisplayRate,
  type OfficeInputs,
} from '@/features/cotizaciones/office/lib/build-quote-office'
import {
  saveOfficeQuote,
  updateOfficeQuote,
} from '@/features/cotizaciones/office/actions'
import { buildOfficeCardContext } from '@/features/cotizaciones/lib/card-context/office'
import { useReturnTo } from '@/hooks/use-return-to'
import { fetchOfficeVehicleCardById } from '@/features/catalogo/queries/office-vehicles.client'
import type { OfficeVehicleCard } from '@/features/catalogo/types'
import type { AppSettings, QuoteKind } from '@/types/database'
import { quoteRates } from '@/features/configuracion/lib/quote-formula'
import { quoteExchangeLabels } from '@/features/configuracion/lib/quote-settings'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type {
  OfficePrefill,
  OfficeState,
  SelectedLead,
} from '@/features/cotizaciones/office/types'

/**
 * Motor del wizard Oficina: estado, cálculo, guardado. La presentación (JSX +
 * visibilidad de modales) vive en `OfficeQuote`.
 *
 * Espeja `use-china-quote.ts`, sin lo que Oficina no tiene: configuración
 * avanzada, constantes congeladas y el par MSRP / precio negociado. Acá hay un
 * solo precio, el acordado.
 */
export function useOfficeQuote({
  settings,
  formulaVersionId,
  prefill,
  asesor,
  exchangeMode,
  showBob,
  editQuoteId,
}: {
  settings: AppSettings
  /**
   * Id que se persiste; `null` = cotización anterior al versionado. Oficina no
   * recibe `formula` porque no tiene ningún parámetro versionable (§9): su
   * versión existe para que el modelo sea simétrico y para poder auditarla.
   */
  formulaVersionId: string | null
  prefill?: OfficePrefill | undefined
  asesor: string
  exchangeMode: ExchangeMode
  showBob: boolean
  /** Si viene, se EDITA esa cotización en vez de crear una nueva. */
  editQuoteId?: string | undefined
}) {
  const rates = useMemo(() => quoteRates(settings), [settings])
  const defaults = useMemo(() => defaultOfficeInputs(rates), [rates])
  const live = useLive()

  const router = useRouter()
  const returnTo = useReturnTo()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  // Tab preventa/final reflejada en ?tab= (persiste al recargar).
  // Editando manda el `kind` guardado; creando, el tab de la URL.
  const initialKind: QuoteKind =
    prefill?.kind ??
    (searchParams.get('tab') === 'final' ? 'final' : 'preliminary')

  const [state, setState] = useState<OfficeState>(() => ({
    ...defaults,
    title: prefill?.title ?? '',
    office_vehicle_id: prefill?.office_vehicle_id ?? null,
    kind: initialKind,
    agreed_price_usd: prefill?.agreed_price_usd ?? 0,
    discount_usd: prefill?.discount_usd ?? 0,
    blue_dollar: prefill?.blue_dollar ?? defaults.blue_dollar,
    official_dollar: prefill?.official_dollar ?? defaults.official_dollar,
    customs_dollar: prefill?.customs_dollar ?? defaults.customs_dollar,
    invoice_number: prefill?.invoice?.invoice_number ?? '',
    invoice_url: prefill?.invoice?.invoice_url ?? '',
    invoice_amount_usd: prefill?.invoice?.invoice_amount_usd ?? null,
    invoice_date: prefill?.invoice?.invoice_date ?? '',
  }))

  const update = useCallback(
    (u: Partial<OfficeState>) => setState((prev) => ({ ...prev, ...u })),
    [],
  )

  // Cambia preventa/final y lo refleja en la URL (?tab=).
  const setKind = useCallback(
    (kind: QuoteKind) => {
      update({ kind })
      const params = new URLSearchParams(Array.from(searchParams.entries()))
      params.set('tab', kind === 'final' ? 'final' : 'preventa')
      router.replace(`${pathname}?${params.toString()}`, { scroll: false })
    },
    [update, searchParams, pathname, router],
  )

  const computed = useMemo(() => computeOfficeQuote(state), [state])

  // Bolivianos de PRESENTACIÓN, al TC del selector. Lo que se persiste sigue
  // siendo `computed.total_bob`, al paralelo — ver `officeDisplayRate`.
  const displayBob = officeDisplayBob(
    computed.total_usd,
    officeDisplayRate(exchangeMode, state),
  )

  // Segundo boliviano, al oficial — solo en modo 'both' (ver
  // `QuoteTotalSummaryCard`). `displayBob` ya cubre el paralelo en ese modo,
  // así que acá solo hace falta el que falta.
  const displayBobOfficial =
    exchangeMode === 'both'
      ? officeDisplayBob(computed.total_usd, state.official_dollar)
      : undefined

  const [selectedLead, setSelectedLead] = useState<SelectedLead>(
    prefill?.lead ?? null,
  )

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  // El vinculado es estado propio, no un `find` sobre la lista: la lista del
  // catálogo pagina server-side, así que el vehículo puede no estar en la
  // página visible — o venir de `?office_vehicle_id=` sin haberse listado.
  const [selectedVehicle, setSelectedVehicle] =
    useState<OfficeVehicleCard | null>(null)
  // El vinculado que llegó por `?office_vehicle_id=` (un enlace viejo) y no
  // se pudo leer: la RLS esconde la fila, o sea, está en la papelera
  // (docs/papelera-vehiculos.md §1.4 punto 4). Una cotización de Oficina ya
  // guardada no llega acá: viaja a la papelera con su unidad (§2.1). Es un
  // estado aparte de "cargando" para no rotular antes de que responda.
  const [linkedVehicleHidden, setLinkedVehicleHidden] = useState(false)

  const prefillVehicleId = prefill?.office_vehicle_id ?? null
  useEffect(() => {
    if (!prefillVehicleId) {
      return
    }
    let active = true
    fetchOfficeVehicleCardById(prefillVehicleId)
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

  /**
   * Al elegir un vehículo del catálogo Oficina: vincula, prellena el título y
   * arranca el precio acordado en el precio publicado (editable).
   *
   * `price_usd` y NUNCA `min_price_usd`: ese es el piso interno de negociación.
   * `OfficeVehicleCard` ni siquiera lo trae — el fetcher lo excluye porque
   * este selector se abre delante del cliente.
   */
  const selectOfficeVehicle = useCallback(
    (v: OfficeVehicleCard | null) => {
      setSelectedVehicle(v)
      setLinkedVehicleHidden(false)
      if (!v) {
        update({ office_vehicle_id: null })
        return
      }
      update({
        office_vehicle_id: v.id,
        title: v.title,
        agreed_price_usd: v.price_usd ?? 0,
      })
    },
    [update],
  )

  /**
   * Refresca la card del vinculado (título/precio/foto) tras editarlo desde
   * el catálogo, sin tocar `state` — el precio acordado de la cotización es
   * independiente del precio publicado una vez vinculado. No-op si el id
   * editado no es el vinculado actual (p.ej. se acaba de crear uno nuevo).
   */
  const refreshSelectedVehicle = useCallback((v: OfficeVehicleCard) => {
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

  const cardContext = buildOfficeCardContext({
    date: new Date().toLocaleDateString('es-BO', {
      timeZone: 'America/La_Paz',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    title: (state.title || '‎').toUpperCase(),
    asesor,
    agreedPriceUsd: state.agreed_price_usd,
    discountUsd: computed.discount_usd,
    blueDollar: state.blue_dollar,
    officialDollar: state.official_dollar,
    customsDollar: state.customs_dollar,
    totalUsd: computed.total_usd,
    exchangeMode,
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
    if (state.agreed_price_usd <= 0) {
      setSaveError('Ingresá el precio acordado.')
      return
    }
    setSaving(true)
    setSaveError(null)

    // Los inputs del motor se arman explícitos y no por destructuring de
    // descarte como en China: son cuatro, y diez `void _x` para complacer al
    // linter serían más largos que la lista.
    const inputs: OfficeInputs = {
      agreed_price_usd: state.agreed_price_usd,
      discount_usd: state.discount_usd,
      blue_dollar: state.blue_dollar,
      official_dollar: state.official_dollar,
      customs_dollar: state.customs_dollar,
    }
    const links = {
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

    const res = editQuoteId
      ? await updateOfficeQuote(editQuoteId, inputs, links).catch(
          (e: unknown) => ({
            error: e instanceof Error ? e.message : 'Error al guardar.',
          }),
        )
      : await saveOfficeQuote(inputs, links).catch((e: unknown) => ({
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

  return {
    defaults,
    state,
    update,
    setKind,
    computed,
    displayBob,
    displayBobOfficial,
    selectedLead,
    setSelectedLead,
    selectedVehicle,
    linkedVehicleHidden,
    selectOfficeVehicle,
    refreshSelectedVehicle,
    saving,
    saveError,
    handleSave,
    cardContext: cardContextWithLabels,
    logoBase64,
  }
}
