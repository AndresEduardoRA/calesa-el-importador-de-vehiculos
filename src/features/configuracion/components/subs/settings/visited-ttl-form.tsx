'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Eye, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { updateVisitedTtl } from '@/features/configuracion/actions/settings-actions'

const MIN_HOURS = 1
const MAX_HOURS = 720

/**
 * Ventana de vigencia del sistema de "visto": cuántas horas queda marcada una
 * card como vista antes de que se descuente sola. Sigue el patrón de
 * `registration-toggle.tsx`: estado local de guardado, sin optimismo,
 * `router.refresh()` al terminar y un «Guardado» que se apaga solo.
 *
 * El rango (1–720h) también se valida en el RPC — acá es sólo UX.
 */
export function VisitedTtlForm({ hours }: { hours: number }) {
  const router = useRouter()
  const [value, setValue] = useState(String(hours))
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = Number(value)
    if (!Number.isFinite(parsed) || parsed < MIN_HOURS || parsed > MAX_HOURS) {
      setError(`Debe ser un número entre ${MIN_HOURS} y ${MAX_HOURS}.`)
      return
    }

    setSaving(true)
    setError(null)
    setDone(false)

    const res = await updateVisitedTtl(parsed)
    setSaving(false)

    if (res.error) {
      setError(res.error)
      return
    }
    setDone(true)
    router.refresh()
    setTimeout(() => setDone(false), 2000)
  }

  return (
    <form onSubmit={onSubmit} className="card flex items-center gap-3 p-4">
      <div className="flex h-8.5 w-8.5 flex-none items-center justify-center rounded-[9px] bg-(--color-surface-3)">
        <Eye size={16} className="text-(--color-ink-soft)" />
      </div>
      <div className="min-w-0 flex-1">
        <label
          className="m-0 block text-[13.5px] font-medium"
          htmlFor="visited_ttl_hours"
        >
          Caducidad del «visto»
        </label>
        <p className="m-0 mt-0.5 text-xs text-(--color-ink-faint)">
          Afecta a todo el equipo
        </p>
        {error && (
          <p className="m-0 mt-1 text-xs text-(--color-rust)">{error}</p>
        )}
      </div>
      <div className="flex flex-none items-center gap-1.5">
        <input
          id="visited_ttl_hours"
          name="visited_ttl_hours"
          type="number"
          min={MIN_HOURS}
          max={MAX_HOURS}
          className="input w-14 px-2 text-center font-mono"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={saving}
        />
        <span className="text-xs text-(--color-ink-faint)">horas</span>
        <button
          type="submit"
          disabled={saving}
          aria-label="Guardar"
          className={cn('btn-icon h-7 w-7', done && 'btn-icon-success')}
        >
          {saving ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Check size={14} />
          )}
        </button>
      </div>
    </form>
  )
}
