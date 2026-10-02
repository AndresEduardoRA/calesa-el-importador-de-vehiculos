'use client'

import { useState } from 'react'
import { Check } from 'lucide-react'
import { Field } from '@/components/ui/ui'

/**
 * Nombre + descripción de un valor de catálogo. Lo usan el alta y la edición
 * en línea: lo único que cambia es el texto del botón y el valor inicial.
 *
 * Presentacional salvo por los dos borradores. No cierra solo: espera a que
 * `onSubmit` diga si salió bien (`true`) para limpiar; si la base rechaza (un
 * nombre repetido, por ejemplo) se queda abierto con lo escrito, y el mensaje
 * lo muestra la tarjeta.
 */
export function CatalogEntryForm({
  initialName = '',
  initialDescription = '',
  submitLabel,
  busy,
  onSubmit,
  onCancel,
}: {
  initialName?: string
  initialDescription?: string
  submitLabel: string
  busy: boolean
  onSubmit: (name: string, description: string) => Promise<boolean>
  onCancel: () => void
}) {
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState(initialDescription)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      return
    }
    await onSubmit(name, description)
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-2">
      <Field label="Nombre *">
        <input
          autoFocus
          aria-label="Nombre"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="input"
        />
      </Field>
      <Field label="Descripción">
        <input
          aria-label="Descripción"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="input"
        />
      </Field>
      <div className="flex gap-1.5">
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className="btn btn-copper btn-sm"
        >
          <Check size={13} /> {submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
