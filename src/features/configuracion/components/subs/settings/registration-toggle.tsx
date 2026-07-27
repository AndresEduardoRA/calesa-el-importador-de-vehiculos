'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import { updateRegistrationOpen } from '@/features/configuracion/actions/settings-actions'

/**
 * Abre o cierra el registro de nuevos usuarios. Es el único ajuste que quedó en
 * el panel del antiguo formulario de configuración: no es configuración de
 * cotización (esa vive ahora en el propio cotizador).
 */
export function RegistrationToggle({ open }: { open: boolean }) {
  const router = useRouter()
  const [value, setValue] = useState(open)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle(next: boolean) {
    setValue(next)
    setSaving(true)
    setError(null)
    setDone(false)
    const res = await updateRegistrationOpen(next)
    setSaving(false)
    if (res.error) {
      setValue(!next)
      setError(res.error)
      return
    }
    setDone(true)
    router.refresh()
    setTimeout(() => setDone(false), 2000)
  }

  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-6">
        <div className="space-y-1">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={value}
              disabled={saving}
              onChange={(e) => toggle(e.target.checked)}
            />
            Permitir nuevos registros
          </label>
          <p className="max-w-sm text-xs text-(--color-ink-faint)">
            Cuando está apagado, el botón «Continuar con Google» no aparece en
            /login/panel. Los asesores existentes siguen pudiendo entrar con
            email y contraseña.
          </p>
        </div>
        <div className="ml-auto flex items-center gap-3">
          {saving && (
            <Loader2
              size={15}
              className="animate-spin text-(--color-ink-faint)"
            />
          )}
          {done && (
            <span className="flex items-center gap-1 text-sm text-pine">
              <Check size={15} /> Guardado
            </span>
          )}
          {error && (
            <span className="text-sm text-(--color-rust)">{error}</span>
          )}
        </div>
      </div>
    </div>
  )
}
