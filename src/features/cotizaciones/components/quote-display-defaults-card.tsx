'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/ui'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Switch } from '@/components/ui/switch'
import { updateQuoteSetting } from '@/features/configuracion/actions/settings-actions'
import {
  defaultExchangeModeForSource,
  defaultShowBobForSource,
  exchangeModeVisibilityForSource,
  EXCHANGE_MODE_VISIBILITY_COLUMN,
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
        Con qué tipo de cambio y con o sin bolivianos arranca una cotización
        nueva, y qué opciones aparecen en el selector del encabezado de cada
        origen. Los campos de tipo de cambio del formulario siempre se muestran.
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
  const [visibility, setVisibility] = useState(
    exchangeModeVisibilityForSource(source, settings),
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

  async function saveModeVisibility(exchangeMode: ExchangeMode, next: boolean) {
    const prev = visibility
    setVisibility({ ...visibility, [exchangeMode]: next })
    setSaving(true)
    setError(null)
    const res = await updateQuoteSetting(
      EXCHANGE_MODE_VISIBILITY_COLUMN[source][exchangeMode],
      next,
      source,
    )
    setSaving(false)
    if (res.error) {
      setVisibility(prev)
      setError(res.error)
      return
    }
    router.refresh()
  }

  const options = exchangeModeOptions(source, labels)
  const visibleOptions = options.filter(
    ({ value }) => visibility[value] || value === mode,
  )
  const visibleCount = options.filter(({ value }) => visibility[value]).length

  return (
    <div className="rounded-lg border border-(--color-line) p-3">
      <p className="mb-2 text-xs font-semibold text-(--color-ink-soft)">
        {IMPORT_SOURCE_LABEL[source] ?? source}
      </p>
      <div className="space-y-3">
        <SegmentedControl
          ariaLabel={`Tipo de cambio por defecto — ${IMPORT_SOURCE_LABEL[source] ?? source}`}
          size="sm"
          options={visibleOptions}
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
        <div className="space-y-2 border-t border-(--color-line) pt-3">
          <p className="text-xs font-medium text-(--color-ink-soft)">
            Opciones visibles en el encabezado
          </p>
          {options.map((option) => {
            const checked = visibility[option.value]
            const locked =
              checked && (option.value === mode || visibleCount === 1)
            return (
              <Switch
                key={option.value}
                size="sm"
                checked={checked}
                onChange={(next) => saveModeVisibility(option.value, next)}
                label={option.label}
                {...(option.value === mode
                  ? { hint: 'Modo por defecto; debe quedar visible.' }
                  : {})}
                disabled={saving || locked}
              />
            )
          })}
        </div>
      </div>
      {error && <p className="mt-2 text-xs text-(--color-rust)">{error}</p>}
    </div>
  )
}
