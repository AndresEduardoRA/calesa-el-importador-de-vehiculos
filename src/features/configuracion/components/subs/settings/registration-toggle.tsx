'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, UserRoundPlus } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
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
  const [error, setError] = useState<string | null>(null)

  async function toggle(next: boolean) {
    setValue(next)
    setSaving(true)
    setError(null)
    const res = await updateRegistrationOpen(next)
    setSaving(false)
    if (res.error) {
      setValue(!next)
      setError(res.error)
      return
    }
    router.refresh()
  }

  return (
    <div className="card flex items-center gap-3 p-4">
      <div className="flex h-8.5 w-8.5 flex-none items-center justify-center rounded-[9px] bg-(--color-surface-3)">
        <UserRoundPlus size={16} className="text-(--color-ink-soft)" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[13.5px] font-medium">
          Registro de cuentas nuevas
        </p>
        <p className="m-0 mt-0.5 text-xs text-(--color-ink-faint)">
          {value
            ? 'Abierto: cualquiera puede crear cuenta desde el login'
            : 'Cerrado: nadie puede crear cuenta desde el login'}
        </p>
        {error && (
          <p className="m-0 mt-1 text-xs text-(--color-rust)">{error}</p>
        )}
      </div>
      {saving ? (
        <Loader2
          size={15}
          className="flex-none animate-spin text-(--color-ink-faint)"
        />
      ) : (
        <Switch
          checked={value}
          onChange={toggle}
          disabled={saving}
          ariaLabel="Permitir nuevos registros"
        />
      )}
    </div>
  )
}
