'use client'

import { useState } from 'react'
import { Building2, Pencil } from 'lucide-react'
import { CompanyInfoForm } from '@/features/configuracion/components/subs/settings/company-info-form'
import type { AppSettings } from '@/types/database'

const READ_FIELDS: { key: keyof AppSettings; label: string; mono?: boolean }[] =
  [
    { key: 'company_legal_name', label: 'Razón social' },
    { key: 'company_tax_id', label: 'NIT', mono: true },
    { key: 'company_address', label: 'Dirección' },
    { key: 'company_phone', label: 'Teléfono', mono: true },
  ]

/**
 * "Datos del negocio" en modo lectura (como en el prototipo), con un botón
 * "Editar" que revela el `CompanyInfoForm` existente sin tocar su lógica de
 * guardado — sólo se le agregó `onSaved` para volver acá al terminar.
 */
export function CompanyInfoCard({ settings }: { settings: AppSettings }) {
  const [editing, setEditing] = useState(false)

  if (editing) {
    return (
      <div className="card p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="m-0 text-[15px] font-semibold">Datos del negocio</p>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="btn btn-ghost btn-sm"
          >
            Volver
          </button>
        </div>
        <CompanyInfoForm
          settings={settings}
          onSaved={() => setEditing(false)}
        />
      </div>
    )
  }

  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9.5 w-9.5 flex-none items-center justify-center rounded-[10px] bg-(--color-copper-soft)">
            <Building2 size={18} className="text-(--color-copper-ink)" />
          </div>
          <div>
            <p className="m-0 text-[15px] font-semibold">Datos del negocio</p>
            <p className="m-0 mt-0.5 text-xs text-(--color-ink-faint)">
              Se imprimen en la cabecera de cada comprobante
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="btn btn-secondary btn-sm flex-none"
        >
          <Pencil size={13} /> Editar
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {READ_FIELDS.map((f) => (
          <div key={f.key} className="border-t border-(--color-line) pt-2.5">
            <p className="m-0 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
              {f.label}
            </p>
            <p
              className={
                f.mono
                  ? 'm-0 mt-0.5 font-mono text-[13.5px]'
                  : 'm-0 mt-0.5 text-[13.5px]'
              }
            >
              {(settings[f.key] as string | null) || '—'}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}
