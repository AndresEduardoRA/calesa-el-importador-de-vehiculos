'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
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
    <form onSubmit={onSubmit} className="card space-y-4 p-5">
      <p className="text-xs text-(--color-ink-faint)">
        Horas que una card queda marcada como &quot;visto&quot; antes de
        descontarse sola. Afecta a todos los usuarios.
      </p>

      <div>
        <label className="label" htmlFor="visited_ttl_hours">
          Ventana de vigencia (horas)
        </label>
        <input
          id="visited_ttl_hours"
          name="visited_ttl_hours"
          type="number"
          min={MIN_HOURS}
          max={MAX_HOURS}
          className="input w-32"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={saving}
        />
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
