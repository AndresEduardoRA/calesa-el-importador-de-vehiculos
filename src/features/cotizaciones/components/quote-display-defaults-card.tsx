'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/ui'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Switch } from '@/components/ui/switch'
import { updateQuoteSetting } from '@/features/configuracion/actions/settings-actions'
import {
  defaultExchangeModeForSource,
  defaultShowExchangeRatesForSource,
  defaultShowBobForSource,
  quoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
import {
  exchangeModeOptions,
  IMPORT_SOURCE_LABEL,
} from '@/features/cotizaciones/constants'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { AppSettings, ImportSource } from '@/types/database'

const SOURCES = [
  'usa',
  'china',
  'office',
] as const satisfies readonly ImportSource[]

/**
 * Los tres defaults de presentación (usa/china/office) juntos — la ÚNICA
 * pantalla que los muestra a los tres a la vez. El ⚙ del propio cotizador
 * (`QuoteModeDefaultModal`) sólo edita el del origen abierto, y manda acá
 * para los otros dos.
 *
 * Cada bloque guarda apenas se toca (mismo patrón que `RegistrationToggle`):
 * no hay un botón "Guardar" compartido entre los tres orígenes, porque el
 * fallo de uno no tiene por qué bloquear a los otros dos.
 */
export function QuoteDisplayDefaultsCard({
  settings,
}: {
  settings: AppSettings
}) {
  const labels = quoteExchangeLabels(settings)
  return (
    <Card className="p-6">
      <h2 className="mb-1 text-sm font-semibold">
        Configuración por defecto de la cotización
      </h2>
      <p className="mb-4 text-xs text-(--color-ink-faint)">
        Con qué tipo de cambio, con o sin bolivianos y con los campos de cambio
        visibles u ocultos arranca una cotización nueva de cada origen. La
        cotización abierta puede cambiarlo desde su propio encabezado sin tocar
        esto.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        {SOURCES.map((source) => (
          <SourceBlock
            key={source}
            source={source}
            settings={settings}
            labels={labels}
          />
        ))}
      </div>
    </Card>
  )
}

function SourceBlock({
  source,
  settings,
  labels,
}: {
  source: ImportSource
  settings: AppSettings
  labels: ReturnType<typeof quoteExchangeLabels>
}) {
  const router = useRouter()
  const [mode, setMode] = useState<ExchangeMode>(
    defaultExchangeModeForSource(source, settings),
  )
  const [showBob, setShowBob] = useState(
    defaultShowBobForSource(source, settings),
  )
  const [showExchangeRates, setShowExchangeRates] = useState(
    defaultShowExchangeRatesForSource(source, settings),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function saveMode(next: ExchangeMode) {
    const prev = mode
    setMode(next)
    setSaving(true)
    setError(null)
    const res = await updateQuoteSetting(
      `quote_exchange_mode_${source}`,
      next,
      source,
    )
    setSaving(false)
    if (res.error) {
      setMode(prev)
      setError(res.error)
      return
    }
    router.refresh()
  }

  async function saveShowBob(next: boolean) {
    const prev = showBob
    setShowBob(next)
    setSaving(true)
    setError(null)
    const res = await updateQuoteSetting(
      `quote_show_bob_${source}`,
      next,
      source,
    )
    setSaving(false)
    if (res.error) {
      setShowBob(prev)
      setError(res.error)
      return
    }
    router.refresh()
  }

  async function saveShowExchangeRates(next: boolean) {
    const prev = showExchangeRates
    setShowExchangeRates(next)
    setSaving(true)
    setError(null)
    const res = await updateQuoteSetting(
      `quote_show_exchange_rates_${source}`,
      next,
      source,
    )
    setSaving(false)
    if (res.error) {
      setShowExchangeRates(prev)
      setError(res.error)
      return
    }
    router.refresh()
  }

  return (
    <div className="rounded-lg border border-(--color-line) p-3">
      <p className="mb-2 text-xs font-semibold text-(--color-ink-soft)">
        {IMPORT_SOURCE_LABEL[source] ?? source}
      </p>
      <div className="space-y-3">
        <SegmentedControl
          ariaLabel={`Tipo de cambio por defecto — ${IMPORT_SOURCE_LABEL[source] ?? source}`}
          size="sm"
          options={exchangeModeOptions(source, labels)}
          value={mode}
          onChange={(v) => saveMode(v as ExchangeMode)}
          disabled={saving}
        />
        <Switch
          size="sm"
          checked={showBob}
          onChange={saveShowBob}
          label="Mostrar bolivianos"
          disabled={saving}
        />
        <Switch
          size="sm"
          checked={showExchangeRates}
          onChange={saveShowExchangeRates}
          label="Mostrar tipos de cambio"
          disabled={saving}
        />
      </div>
      {error && <p className="mt-2 text-xs text-(--color-rust)">{error}</p>}
    </div>
  )
}
