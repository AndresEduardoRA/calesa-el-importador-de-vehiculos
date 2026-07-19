'use client'

import { useState } from 'react'
import { Loader2, Check, DollarSign } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { updateDollarRates } from '@/features/configuracion/actions/settings-actions'

export function DollarInputs({
  initialOfficial,
  initialBlue,
  exchangeMode = 'both',
}: {
  initialOfficial: number
  initialBlue: number
  exchangeMode?: 'official' | 'blue' | 'both'
}) {
  const [official, setOfficial] = useState(String(initialOfficial))
  const [blue, setBlue] = useState(String(initialBlue))
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  const showOfficial = exchangeMode === 'official' || exchangeMode === 'both'
  const showBlue = exchangeMode === 'blue' || exchangeMode === 'both'
  const cols = showOfficial && showBlue ? 'grid-cols-2' : 'grid-cols-1'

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
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <DollarSign size={15} className="text-(--color-copper)" />
        <h3 className="font-semibold">Tipo de cambio</h3>
      </div>
      <form onSubmit={handleSubmit} className={`grid ${cols} gap-3`}>
        {showOfficial ? (
          <Field label="Dólar oficial">
            <input
              name="quote_official_dollar"
              type="number"
              step="0.01"
              min="0.01"
              className="input"
              value={official}
              onChange={(e) => setOfficial(e.target.value)}
              required
            />
          </Field>
        ) : (
          <input type="hidden" name="quote_official_dollar" value={official} />
        )}
        {showBlue ? (
          <Field label="Dólar paralelo">
            <input
              name="quote_blue_dollar"
              type="number"
              step="0.01"
              min="0.01"
              className="input"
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
            className="btn btn-sm btn-copper w-full"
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
