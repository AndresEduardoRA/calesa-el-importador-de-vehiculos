'use client'

import { useState } from 'react'
import { Loader2, Check, DollarSign, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { updateDollarRates } from '@/features/configuracion/actions/settings-actions'
import { formatGapPercent } from '@/features/configuracion/lib/rate-card-image'
import { RateCardShareView } from '@/features/configuracion/components/subs/rate-card-share-view'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
  type ExchangeMode,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'

/**
 * `panel`: widget lateral (el original). `hero`: elemento principal de una
 * página — mismo formulario, tipografía y controles más grandes.
 *
 * Solo cambia la presentación: los `name` de los inputs, `handleSubmit` y el
 * contrato con `updateDollarRates` son idénticos en ambas escalas.
 */
export type DollarInputsScale = 'panel' | 'hero'

/** Input con el prefijo "Bs" dentro del recuadro — mismo patrón que
 * `AffixInput` en `cotizaciones/china/.../catalog-vehicle-modal.tsx`, pero
 * local: es privado en ese archivo, así que se replica en vez de importar
 * entre features (ver "Dirección de dependencia" en CLAUDE.md). */
function RateField({
  label,
  name,
  value,
  onChange,
}: {
  label: string
  name: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={name}
        className="mb-1 block text-xs font-semibold tracking-wide text-(--color-ink-faint) uppercase"
      >
        {label}
      </label>
      <div className="relative min-w-0">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-(--color-ink-faint)">
          Bs
        </span>
        <input
          id={name}
          name={name}
          type="number"
          step="0.01"
          min="0.01"
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="input min-w-0 w-full pl-9 text-[19px] font-semibold tabular"
        />
      </div>
    </div>
  )
}

export function DollarInputs({
  initialOfficial,
  initialBlue,
  exchangeMode = 'both',
  labels = FALLBACK_QUOTE_EXCHANGE_LABELS,
  scale = 'panel',
  hideHeading = false,
  onSaved,
}: {
  initialOfficial: number
  initialBlue: number
  exchangeMode?: ExchangeMode
  labels?: QuoteExchangeLabels
  scale?: DollarInputsScale
  /**
   * Oculta el encabezado propio, para cuando el contenedor ya lo pone (el modal
   * del topbar, cuyo header dice lo mismo). Solo presentación.
   */
  hideHeading?: boolean
  /**
   * Se invoca tras un guardado exitoso. Para el llamador que necesita reaccionar
   * al cambio (refrescar el server render, cerrar el modal que lo contiene);
   * sin ella el componente se comporta igual que antes.
   */
  onSaved?: () => void
}) {
  const [official, setOfficial] = useState(String(initialOfficial))
  const [blue, setBlue] = useState(String(initialBlue))
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [view, setView] = useState<'edit' | 'share'>('edit')

  const blueLabel = `Dólar ${rateForMode(
    exchangeMode,
    {
      official: Number(official),
      parallel: Number(blue),
      // El atajo del topbar edita sólo oficial/paralelo; su modo resumido
      // nunca es `customs`, así que esta rama no se selecciona acá.
      customs: Number(blue),
    },
    labels,
  ).parallelFieldLabel.toLowerCase()}`

  const hero = scale === 'hero'

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setDone(false)
    const fd = new FormData(e.currentTarget)
    const res = await updateDollarRates(fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    setDone(true)
    toast.success('Tipo de cambio actualizado')
    setTimeout(() => setDone(false), 2500)
    onSaved?.()
  }

  if (view === 'share') {
    return (
      <RateCardShareView
        oficial={Number(official)}
        paralelo={Number(blue)}
        labels={labels}
        onBack={() => setView('edit')}
      />
    )
  }

  return (
    <div className={hero ? 'space-y-4' : 'space-y-3'}>
      {!hideHeading && (
        <div className="flex items-center gap-2">
          <DollarSign
            size={hero ? 20 : 15}
            className="text-(--color-copper) shrink-0"
          />
          {hero ? (
            <h2 className="text-xl font-bold sm:text-2xl">Tipo de cambio</h2>
          ) : (
            <h3 className="font-semibold">Tipo de cambio</h3>
          )}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className={`grid grid-cols-2 ${hero ? 'gap-4' : 'gap-3'}`}>
          <RateField
            label={`Dólar ${labels.official.toLowerCase()}`}
            name="quote_official_dollar"
            value={official}
            onChange={setOfficial}
          />
          <RateField
            label={blueLabel}
            name="quote_blue_dollar"
            value={blue}
            onChange={setBlue}
          />
        </div>

        <div className="flex items-center justify-between rounded-lg bg-(--color-surface-2) px-3 py-2 text-sm">
          <span className="text-(--color-ink-faint)">
            Brecha entre {labels.official.toLowerCase()} y{' '}
            {labels.blue.toLowerCase()}
          </span>
          <span className="font-semibold tabular">
            {formatGapPercent(Number(official), Number(blue))}
          </span>
        </div>

        <button
          type="submit"
          disabled={saving}
          className={`btn btn-copper w-full ${hero ? '' : 'btn-sm'}`}
        >
          {saving ? (
            <Loader2 size={14} className="animate-spin" />
          ) : done ? (
            <Check size={14} />
          ) : (
            <DollarSign size={14} />
          )}
          {done ? 'Guardado' : 'Actualizar tipo de cambio'}
        </button>
      </form>

      <button
        type="button"
        onClick={() => setView('share')}
        className={`btn btn-secondary w-full ${hero ? '' : 'btn-sm'}`}
      >
        <Share2 size={14} />
        Compartir con clientes
      </button>
    </div>
  )
}
