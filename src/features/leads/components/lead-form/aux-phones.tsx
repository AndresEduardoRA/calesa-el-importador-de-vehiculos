'use client'

import { Phone, Plus, X } from 'lucide-react'
import { CountryDialCodeSelect } from '@/components/ui/country-dial-code-select'
import type { UseLeadFormReturn } from './use-lead-form'

export function AuxPhones({ form }: { form: UseLeadFormReturn }) {
  const {
    auxPhones,
    addPhone,
    removePhone,
    updateAuxLocal,
    updateAuxLabel,
    updateAuxCountry,
  } = form

  return (
    <div className="rounded-lg border border-(--color-line) bg-(--color-paper-soft) p-2.5">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-(--color-ink-faint)">
        <Phone size={11} /> Teléfonos adicionales
      </div>
      {auxPhones.length > 0 && (
        <div className="mb-2 space-y-2">
          {auxPhones.map((p) => (
            <div key={p.key} className="flex flex-wrap gap-2">
              <CountryDialCodeSelect
                value={p.country.code}
                onChange={(c) => updateAuxCountry(p.key, c)}
                className="w-28 shrink-0 bg-(--color-surface)"
              />
              <input
                type="tel"
                className="input min-w-32 flex-1 bg-(--color-surface)"
                value={p.local}
                onChange={(e) => updateAuxLocal(p.key, e.target.value)}
                placeholder="7xxxxxxx"
              />
              <input
                type="text"
                className="input min-w-32 flex-1 bg-(--color-surface)"
                value={p.label}
                onChange={(e) => updateAuxLabel(p.key, e.target.value)}
                placeholder="Ej. Oficina, WhatsApp…"
              />
              <button
                type="button"
                onClick={() => removePhone(p.key)}
                className="btn btn-ghost btn-sm shrink-0"
                aria-label="Eliminar teléfono"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
      <button type="button" onClick={addPhone} className="btn btn-ghost btn-sm">
        <Plus size={14} /> Agregar teléfono
      </button>
    </div>
  )
}
