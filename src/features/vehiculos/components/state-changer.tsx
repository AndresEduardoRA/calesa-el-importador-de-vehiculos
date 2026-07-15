'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, ChevronDown } from 'lucide-react'
import { StatePill } from '@/components/ui/ui'
import { contrastText } from '@/lib/utils'
import { usePrompt } from '@/components/ui/use-confirm'
// import type { StateRow } from "@/types/database";

export function StateChanger({
  current,
  targets,
  onChange,
}: {
  current: {
    id: string
    name: string
    color: string
    is_initial: boolean
    allowed_roles: string[]
    is_final: boolean
  } | null
  targets: {
    id: string
    name: string
    color: string
    is_initial: boolean
    allowed_roles: string[]
    is_final: boolean
  }[]
  onChange: (
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { promptText, dialog } = usePrompt()

  async function pick(target: {
    id: string
    name: string
    color: string
    is_initial: boolean
    allowed_roles: string[]
    is_final: boolean
  }) {
    setPending(target.id)
    setError(null)
    const note = await promptText(
      `Nota para el cambio a "${target.name}" (opcional):`,
    )
    const res = await onChange(target.id, note)
    setPending(null)
    if (res.error) {
      setError(res.error)
      return
    }
    setOpen(false)
    router.refresh()
  }

  return (
    <div>
      {dialog}
      <div className="flex items-center gap-2">
        <StatePill name={current?.name ?? null} color={current?.color} />
        {targets.length > 0 && (
          <button
            onClick={() => setOpen((o) => !o)}
            className="btn btn-ghost btn-sm"
          >
            Cambiar estado <ChevronDown size={14} />
          </button>
        )}
      </div>

      {open && (
        <div className="mt-3 space-y-1.5 rounded border border-[var(--color-line)] bg-[var(--color-surface)] p-2">
          <p className="px-2 py-1 text-xs text-[var(--color-ink-faint)]">
            Transiciones disponibles:
          </p>
          {targets.map((t) => (
            <button
              key={t.id}
              onClick={() => pick(t)}
              disabled={pending !== null}
              className="flex w-full items-center justify-between rounded px-2 py-2 text-left text-sm hover:bg-[var(--color-surface-2)]"
            >
              <span className="flex items-center gap-2">
                <span
                  className="badge border-transparent"
                  style={{ background: t.color, color: contrastText(t.color) }}
                >
                  {t.name}
                </span>
                {t.is_final && (
                  <span className="text-xs text-[var(--color-ink-faint)]">
                    final
                  </span>
                )}
              </span>
              {pending === t.id && (
                <Loader2 size={14} className="animate-spin" />
              )}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="mt-2 text-xs text-[var(--color-rust)]">{error}</p>
      )}
    </div>
  )
}
