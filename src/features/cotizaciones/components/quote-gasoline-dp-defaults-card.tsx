'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card } from '@/components/ui/ui'
import { updateQuoteSetting } from '@/features/configuracion/actions/settings-actions'
import type { GasolineDpDefaults } from '@/features/configuracion/lib/gasoline-dp-defaults'

const SOURCES = [
  { key: 'usa', label: 'USA' },
  { key: 'china', label: 'China' },
] as const

/**
 * Edición acotada del FACTOR DP GASOLINA publicado por origen. No recibe ids,
 * versiones, el resto de `params` ni historial: esos datos siguen detrás de
 * `canSeeQuoteFormulas()`; esta tarjeta sólo publica una nueva versión usando
 * el mismo camino que el ⚙ de la celda del wizard.
 */
export function QuoteGasolineDpDefaultsCard({
  defaults,
}: {
  defaults: GasolineDpDefaults
}) {
  return (
    <Card className="p-6">
      <h2 className="mb-1 text-sm font-semibold">FACTOR DP GASOLINA</h2>
      <p className="mb-4 text-xs text-(--color-ink-faint)">
        Valores por defecto para cotizaciones nuevas. USA y China tienen su
        propio valor; cada cotización puede cambiarlo sin modificar estos
        valores por defecto.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        {SOURCES.map((source) => (
          <FactorInput
            key={source.key}
            source={source.key}
            label={source.label}
            initialValue={defaults[source.key]}
          />
        ))}
      </div>
    </Card>
  )
}

function FactorInput({
  source,
  label,
  initialValue,
}: {
  source: 'usa' | 'china'
  label: string
  initialValue: number | null
}) {
  const router = useRouter()
  const [current, setCurrent] = useState(initialValue)
  const [draft, setDraft] = useState(
    initialValue == null ? '' : String(initialValue),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const parsed = Number(draft)
  const valid = draft.trim() !== '' && Number.isFinite(parsed)
  const nextValue = valid ? Math.round(parsed * 100000) / 100000 : 0
  const changed = valid && nextValue !== current

  async function save() {
    if (!changed || saving) {
      return
    }
    setSaving(true)
    setError(null)
    const result = await updateQuoteSetting(
      'quote_gasoline_dp_factor',
      nextValue,
      source,
    )
    setSaving(false)

    if (result.error) {
      setError(result.error)
      return
    }

    setCurrent(nextValue)
    setDraft(String(nextValue))
    toast.success(`Factor DP gasolina actualizado en ${label}`)
    router.refresh()
  }

  return (
    <div className="rounded-lg border border-(--color-line) p-3">
      <label
        htmlFor={`gasoline-dp-${source}`}
        className="mb-2 block text-xs font-semibold text-(--color-ink-soft)"
      >
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={`gasoline-dp-${source}`}
          type="number"
          step={0.01}
          className="input min-w-0 flex-1 tabular-nums"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            setError(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void save()
            }
          }}
          disabled={saving}
          aria-invalid={!valid}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm shrink-0"
          onClick={() => void save()}
          disabled={!changed || saving}
        >
          {saving && <Loader2 size={14} className="animate-spin" />}
          Guardar
        </button>
      </div>
      {!valid && (
        <p className="mt-2 text-xs text-(--color-rust)">
          Ingresa un número válido.
        </p>
      )}
      {error && <p className="mt-2 text-xs text-(--color-rust)">{error}</p>}
    </div>
  )
}
