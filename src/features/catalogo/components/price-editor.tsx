'use client'

import { Loader2, Pencil, Check, X } from 'lucide-react'

export interface PriceField {
  name: string
  label: string
  currency: 'USD' | 'BOB'
  value: number | null
}

const CURRENCY_LABEL: Record<PriceField['currency'], string> = {
  USD: 'USD',
  BOB: 'Bs.',
}

/**
 * Edición rápida de uno o más campos de precio, compartida entre el drawer de
 * China y el de Oficina: mismo alternar lectura/edición, mismo input con
 * badge de moneda al lado, mismo manejo de guardando/error — solo cambian los
 * campos que cada origen pasa en `fields` y qué hace `onSave`.
 */
export function PriceEditor({
  fields,
  editing,
  saving,
  error,
  onStartEdit,
  onCancelEdit,
  onFieldChange,
  onSave,
}: {
  fields: PriceField[]
  editing: boolean
  saving: boolean
  error: string | null
  onStartEdit: () => void
  onCancelEdit: () => void
  onFieldChange: (name: string, value: number | null) => void
  onSave: () => void
}) {
  if (!editing) {
    return (
      <button
        type="button"
        onClick={onStartEdit}
        className="btn btn-ghost btn-sm gap-1.5"
      >
        <Pencil size={13} />
        Editar precio
      </button>
    )
  }

  return (
    <div className="space-y-3 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <label key={field.name} className="block text-sm">
            <span className="mb-1 block text-xs text-(--color-ink-faint)">
              {field.label}
            </span>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                value={field.value ?? ''}
                disabled={saving}
                onChange={(e) => {
                  const raw = e.target.value
                  onFieldChange(field.name, raw === '' ? null : Number(raw))
                }}
                className="input"
              />
              <span className="shrink-0 rounded bg-(--color-surface-3) px-2 py-1 text-xs font-medium text-(--color-ink-soft)">
                {CURRENCY_LABEL[field.currency]}
              </span>
            </div>
          </label>
        ))}
      </div>

      {error && (
        <p className="text-sm text-(--color-rust-ink)" role="alert">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancelEdit}
          disabled={saving}
          className="btn btn-ghost btn-sm gap-1"
        >
          <X size={13} />
          Cancelar
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="btn btn-copper btn-sm gap-1"
        >
          {saving ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <Check size={13} />
          )}
          Guardar
        </button>
      </div>
    </div>
  )
}
