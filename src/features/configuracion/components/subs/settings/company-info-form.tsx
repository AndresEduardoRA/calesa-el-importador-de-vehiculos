'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import { updateCompanyInfo } from '@/features/configuracion/actions/settings-actions'
import type { AppSettings } from '@/types/database'

const FIELDS: { key: keyof AppSettings; label: string; hint?: string }[] = [
  { key: 'company_legal_name', label: 'Razón social' },
  { key: 'company_tax_id', label: 'NIT' },
  { key: 'company_address', label: 'Dirección' },
  { key: 'company_phone', label: 'Teléfono' },
]

/**
 * Datos del negocio que se imprimen en los comprobantes de venta.
 *
 * Sigue el patrón de `registration-toggle.tsx`: estado local de guardado, sin
 * optimismo, `router.refresh()` al terminar y un «Guardado» que se apaga solo.
 *
 * Los cuatro campos pueden quedar vacíos — el comprobante se imprime con lo que
 * haya. No se les pone valor de ejemplo a propósito: un NIT inventado impreso
 * en un documento real sería peor que un hueco.
 */
export function CompanyInfoForm({
  settings,
  onSaved,
}: {
  settings: AppSettings
  /** Se llama tras un guardado exitoso — por ejemplo, `CompanyInfoCard` lo usa
   * para volver a la vista de sólo lectura. Opcional: sin consumidor, no
   * cambia nada. */
  onSaved?: () => void
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setDone(false)

    const res = await updateCompanyInfo(new FormData(e.currentTarget))
    setSaving(false)

    if (res.error) {
      setError(res.error)
      return
    }
    setDone(true)
    router.refresh()
    onSaved?.()
    setTimeout(() => setDone(false), 2000)
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-4 p-5">
      <p className="text-xs text-(--color-ink-faint)">
        Se imprimen en la cabecera de los comprobantes de venta. Podés dejar
        vacío lo que todavía no tengas.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <div key={f.key}>
            <label className="label" htmlFor={f.key}>
              {f.label}
            </label>
            <input
              id={f.key}
              name={f.key}
              className="input"
              defaultValue={(settings[f.key] as string | null) ?? ''}
              disabled={saving}
            />
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          className="btn btn-copper btn-sm"
          disabled={saving}
        >
          {saving && <Loader2 size={14} className="animate-spin" />}
          Guardar
        </button>

        {done && (
          <span className="flex items-center gap-1 text-sm text-pine">
            <Check size={15} /> Guardado
          </span>
        )}
        {error && <span className="text-sm text-(--color-rust)">{error}</span>}
      </div>
    </form>
  )
}
