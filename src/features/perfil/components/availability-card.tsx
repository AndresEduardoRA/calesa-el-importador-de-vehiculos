'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { updateAvailability } from '@/features/perfil/actions/queue-actions'

/**
 * Switch de `web_advisor_queue.is_available`, solo para `role === 'advisor'`
 * (ver `PerfilScreen`). El control dice qué pasa al apagarse en vez de ser un
 * interruptor mudo: que las solicitudes abiertas siguen siendo del asesor
 * hasta que venzan, y qué le toca al visitante si nadie más queda disponible.
 */
export function AvailabilityCard({ isAvailable }: { isAvailable: boolean }) {
  const router = useRouter()
  const [value, setValue] = useState(isAvailable)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle(next: boolean) {
    setValue(next)
    setSaving(true)
    setError(null)
    const res = await updateAvailability(next)
    setSaving(false)
    if (res.error) {
      setValue(!next)
      setError(res.error)
      return
    }
    router.refresh()
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-card-bg) shadow-theme-sm">
      <div className="border-b border-(--color-line) bg-(--color-surface) px-4.5 py-3.5">
        <p className="text-[13px] font-semibold">Disponibilidad en la web</p>
      </div>
      <div className="space-y-3 p-4.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {value ? 'En la rueda de reparto' : 'Fuera de la rueda'}
            </p>
            <p className="mt-0.5 text-xs text-(--color-ink-faint)">
              {value
                ? 'Podés recibir una asignación nueva del sitio web en cualquier momento.'
                : 'No vas a recibir asignaciones nuevas del sitio web.'}
            </p>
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
              ariaLabel="Disponibilidad en la cola de contactos web"
            />
          )}
        </div>

        {error && <p className="text-xs text-(--color-rust)">{error}</p>}

        <p className="border-t border-(--color-line)/60 pt-3 text-xs text-(--color-ink-faint)">
          Tus solicitudes abiertas siguen siendo tuyas hasta que venzan: esto no
          las abandona, solo te saca del reparto de las nuevas. Si te apagás y
          no queda nadie más disponible, el visitante recibe el WhatsApp general
          de la empresa en vez de un asesor.
        </p>
      </div>
    </div>
  )
}
