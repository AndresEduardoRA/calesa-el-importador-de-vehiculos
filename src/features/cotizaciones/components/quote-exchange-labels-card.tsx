'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card } from '@/components/ui/ui'
import { updateQuoteExchangeLabels } from '@/features/configuracion/actions/settings-actions'
import {
  QUOTE_LABEL_MAX_LENGTH,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'

/**
 * Copy de los cuatro tipos de dólar que entiende el cotizador.
 */
export function QuoteExchangeLabelsCard({
  labels: initialLabels,
}: {
  labels: QuoteExchangeLabels
}) {
  const [labels, setLabels] = useState(initialLabels)
  const [saving, setSaving] = useState(false)

  function update<K extends keyof QuoteExchangeLabels>(key: K, value: string) {
    setLabels((previous) => ({ ...previous, [key]: value }))
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    const result = await updateQuoteExchangeLabels(labels)
    setSaving(false)
    if (result.error) {
      toast.error(result.error)
      return
    }
    setLabels((current) => ({
      official: current.official.trim(),
      blue: current.blue.trim(),
      unified: current.unified.trim(),
      customs: current.customs.trim(),
    }))
    toast.success('Nombres de tipos de dólar actualizados')
  }

  return (
    <Card className="p-6">
      <h2 className="mb-1 text-sm font-semibold">Nombres de tipos de dólar</h2>
      <p className="mb-4 text-xs text-(--color-ink-faint)">
        Se usan al renderizar el cotizador, el listado y las nuevas
        exportaciones. Un PDF o una imagen ya exportados conservan el nombre con
        el que se generaron; al reexportar, incluso una cotización antigua,
        aparece el nombre actual.
      </p>

      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <LabelInput
            id="quote_label_official"
            label="Dólar oficial"
            value={labels.official}
            onChange={(value) => update('official', value)}
          />
          <LabelInput
            id="quote_label_blue"
            label="Dólar paralelo"
            value={labels.blue}
            onChange={(value) => update('blue', value)}
          />
          <LabelInput
            id="quote_label_unified"
            label="Dólar unificado"
            value={labels.unified}
            onChange={(value) => update('unified', value)}
          />
          <LabelInput
            id="quote_label_customs"
            label="Dólar aduanero"
            value={labels.customs}
            onChange={(value) => update('customs', value)}
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="btn btn-copper btn-sm"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Guardar nombres
          </button>
        </div>
      </form>
    </Card>
  )
}

function LabelInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label
      className="block text-xs font-medium text-(--color-ink-soft)"
      htmlFor={id}
    >
      {label}
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={QUOTE_LABEL_MAX_LENGTH}
        required
        className="input mt-1 w-full"
      />
    </label>
  )
}
