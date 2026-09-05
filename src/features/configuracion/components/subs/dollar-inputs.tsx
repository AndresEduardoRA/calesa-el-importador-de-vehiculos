'use client'

import { useState } from 'react'
import { Loader2, Check, DollarSign } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { updateDollarRates } from '@/features/configuracion/actions/settings-actions'

/**
 * `panel`: widget lateral (el original). `hero`: elemento principal de una
 * página — mismo formulario, tipografía y controles más grandes.
 *
 * Solo cambia la presentación: los `name` de los inputs, `handleSubmit` y el
 * contrato con `updateDollarRates` son idénticos en ambas escalas.
 */
export type DollarInputsScale = 'panel' | 'hero'

export function DollarInputs({
  initialOfficial,
  initialBlue,
  exchangeMode = 'both',
  scale = 'panel',
  hideHeading = false,
  onSaved,
}: {
  initialOfficial: number
  initialBlue: number
  exchangeMode?: 'official' | 'blue' | 'unified' | 'both'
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

  const showOfficial = exchangeMode === 'official' || exchangeMode === 'both'
  const showBlue =
    exchangeMode === 'blue' ||
    exchangeMode === 'both' ||
    exchangeMode === 'unified'
  const blueLabel =
    exchangeMode === 'unified' ? 'Dólar unificado' : 'Dólar paralelo'
  const cols = showOfficial && showBlue ? 'grid-cols-2' : 'grid-cols-1'

  const hero = scale === 'hero'
  const inputClass = hero
    ? 'input h-auto py-3 text-2xl font-semibold tabular sm:text-3xl'
    : 'input'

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
      <form
        onSubmit={handleSubmit}
        className={`grid ${cols} ${hero ? 'gap-4' : 'gap-3'}`}
      >
        {showOfficial ? (
          <Field label="Dólar oficial">
            <input
              name="quote_official_dollar"
              type="number"
              step="0.01"
              min="0.01"
              className={inputClass}
              value={official}
              onChange={(e) => setOfficial(e.target.value)}
              required
            />
          </Field>
        ) : (
          <input type="hidden" name="quote_official_dollar" value={official} />
        )}
        {showBlue ? (
          <Field label={blueLabel}>
            <input
              name="quote_blue_dollar"
              type="number"
              step="0.01"
              min="0.01"
              className={inputClass}
              value={blue}
              onChange={(e) => setBlue(e.target.value)}
              required
            />
          </Field>
        ) : (
          <input type="hidden" name="quote_blue_dollar" value={blue} />
        )}
        <div className={showOfficial && showBlue ? 'col-span-2' : ''}>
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
        </div>
      </form>
    </div>
  )
}
