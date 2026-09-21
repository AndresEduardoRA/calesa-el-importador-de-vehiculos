'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { updateQuoteSetting } from '@/features/configuracion/actions/settings-actions'
import {
  defaultExchangeModeForSource,
  defaultShowExchangeRatesForSource,
  defaultShowBobForSource,
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  quoteExchangeLabels,
  rateForMode,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
import {
  exchangeModeOptions,
  IMPORT_SOURCE_LABEL,
} from '@/features/cotizaciones/constants'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import type { ExchangeMode } from '@/features/cotizaciones/types'

/**
 * Edita el **modo de cotización por defecto del origen abierto**
 * (`quote_exchange_mode_{source}`, `quote_show_bob_{source}` y
 * `quote_show_exchange_rates_{source}`) con el que arrancan las cotizaciones
 * nuevas de ESE origen. Los controles del encabezado siguen afectando sólo a
 * la cotización abierta.
 *
 * Sólo edita `source` — no los otros dos. Antes escribía un default global
 * único y por eso el ⚙ abierto desde China podía fijar el modo con el que
 * arrancaba USA; desde que el storage es por origen
 * (`20260909010000_quote_exchange_mode_by_source.sql`) eso ya no tiene
 * sentido (y en China ni siquiera ofrecería las mismas opciones), así que el
 * aviso manda a `/configuracion/cotizacion` para los otros dos.
 */
export function QuoteModeDefaultModal({
  open,
  onClose,
  currentMode,
  currentShowBob,
  currentShowExchangeRates,
  labels,
  onApplyLocal,
}: {
  open: boolean
  onClose: () => void
  /** Modo con el que se está trabajando ahora mismo. */
  currentMode: ExchangeMode
  currentShowBob: boolean
  currentShowExchangeRates: boolean
  labels: QuoteExchangeLabels
  onApplyLocal: (
    mode: ExchangeMode,
    showBob: boolean,
    showExchangeRates: boolean,
  ) => void
}) {
  const router = useRouter()
  const { settings, source } = useQuoteDefaults()
  const defaultMode = settings
    ? defaultExchangeModeForSource(source, settings)
    : 'both'
  const defaultShowBob = settings
    ? defaultShowBobForSource(source, settings)
    : false
  const defaultShowExchangeRates = settings
    ? defaultShowExchangeRatesForSource(source, settings)
    : true
  const currentLabels = settings
    ? quoteExchangeLabels(settings)
    : FALLBACK_QUOTE_EXCHANGE_LABELS

  const [mode, setMode] = useState<ExchangeMode>(defaultMode)
  const [showBob, setShowBob] = useState(defaultShowBob)
  const [showExchangeRates, setShowExchangeRates] = useState(
    defaultShowExchangeRates,
  )
  const [applyHere, setApplyHere] = useState(true)
  const [saving, setSaving] = useState(false)

  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setMode(defaultMode)
      setShowBob(defaultShowBob)
      setShowExchangeRates(defaultShowExchangeRates)
      setApplyHere(true)
    }
  }

  const changed =
    mode !== defaultMode ||
    showBob !== defaultShowBob ||
    showExchangeRates !== defaultShowExchangeRates
  const sourceLabel = IMPORT_SOURCE_LABEL[source] ?? source

  async function save() {
    setSaving(true)
    const res = await updateQuoteSetting(
      `quote_exchange_mode_${source}`,
      mode,
      source,
    )
    const res2 = res.error
      ? res
      : await updateQuoteSetting(`quote_show_bob_${source}`, showBob, source)
    const res3 = res2.error
      ? res2
      : await updateQuoteSetting(
          `quote_show_exchange_rates_${source}`,
          showExchangeRates,
          source,
        )
    setSaving(false)
    if (res3.error) {
      toast.error(res3.error)
      return
    }
    if (applyHere) {
      onApplyLocal(mode, showBob, showExchangeRates)
    }
    toast.success(`Configuración por defecto de ${sourceLabel} actualizada`)
    router.refresh()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Configuración por defecto — ${sourceLabel}`}
      size="sm"
    >
      <div className="space-y-4">
        <div className="flex gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/25 dark:text-amber-100">
          <AlertTriangle size={14} className="mt-px shrink-0" />
          <span>
            Con esto arrancan{' '}
            <strong>las cotizaciones nuevas de {sourceLabel}</strong>. El
            selector del encabezado sigue cambiando sólo la cotización abierta.
            Para los otros orígenes, andá a{' '}
            <Link href="/configuracion/cotizacion" className="underline">
              /configuracion/cotizacion
            </Link>
            .
          </span>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft)">
            Tipo de cambio por defecto
          </p>
          <div className="flex flex-wrap gap-4">
            {exchangeModeOptions(source, labels).map((m) => (
              <label
                key={m.value}
                className="flex cursor-pointer items-center gap-2 text-sm"
              >
                <input
                  type="radio"
                  name="quote-default-exchange-mode"
                  checked={mode === m.value}
                  onChange={() => setMode(m.value)}
                />
                {m.label}
              </label>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm select-none">
          <input
            type="checkbox"
            checked={showBob}
            onChange={(e) => setShowBob(e.target.checked)}
          />
          Mostrar el total en bolivianos
        </label>

        <label className="flex cursor-pointer items-start gap-2 text-sm select-none">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={showExchangeRates}
            onChange={(e) => setShowExchangeRates(e.target.checked)}
          />
          <span>
            Mostrar los tipos de cambio
            <span className="block text-xs text-(--color-ink-faint)">
              Muestra los campos de dólar oficial y paralelo en el formulario.
            </span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-2 text-sm select-none">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={applyHere}
            onChange={(e) => setApplyHere(e.target.checked)}
          />
          <span>
            Aplicar también a esta cotización
            <span className="block text-xs text-(--color-ink-faint)">
              Si lo desmarcas, la cotización abierta se queda en{' '}
              {(
                rateForMode(
                  currentMode,
                  { official: 0, parallel: 0 },
                  currentLabels,
                ).label ?? 'oficial y paralelo'
              ).toLowerCase()}
              , {currentShowBob ? 'con' : 'sin'} bolivianos y{' '}
              {currentShowExchangeRates ? 'mostrando' : 'ocultando'} los tipos
              de cambio.
            </span>
          </span>
        </label>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Cancelar
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!changed || saving}
            className="btn btn-copper"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Guardar por defecto
          </button>
        </div>
      </div>
    </Modal>
  )
}
