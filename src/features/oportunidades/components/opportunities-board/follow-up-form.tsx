'use client'

import { useRouter } from 'next/navigation'
import { useState, useRef } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import type { FollowUpType } from '@/types/database'
import { followUpTypeLabel } from '@/lib/utils'
import { localInputToISO } from '@/lib/dates'

type ActionResult = { ok?: boolean; error?: string }

export function FollowUpForm({
  leadId,
  onAdd,
  onClose,
}: {
  leadId: string
  onAdd: (leadId: string, fd: FormData) => Promise<ActionResult>
  onClose: () => void
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [type, setType] = useState<FollowUpType>('note')
  const [isReminder, setIsReminder] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('type', type)
    if (isReminder) {
      fd.set('is_reminder', 'on')
    }
    const ra = fd.get('reminder_at')
    if (typeof ra === 'string' && ra) {
      fd.set('reminder_at', localInputToISO(ra) ?? ra)
    }
    setSaving(true)
    const res = await onAdd(leadId, fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Seguimiento registrado')
    formRef.current?.reset()
    setIsReminder(false)
    onClose()
    router.refresh()
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="mt-2 space-y-2 border-t border-(--color-line) pt-2 text-xs"
    >
      <div className="flex flex-wrap gap-1">
        {(Object.entries(followUpTypeLabel) as [FollowUpType, string][]).map(
          ([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setType(v)}
              className={`rounded-full border px-2 py-0.5 font-medium transition-colors ${
                type === v
                  ? 'border-(--color-copper) bg-(--color-copper) text-white'
                  : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft)'
              }`}
            >
              {l}
            </button>
          ),
        )}
      </div>
      <input
        name="summary"
        required
        className="w-full rounded border border-(--color-line) bg-(--color-surface) px-2 py-1 text-xs outline-none focus:border-(--color-copper)"
        placeholder="Resumen del contacto…"
        autoFocus
      />
      <label className="flex cursor-pointer items-center gap-1.5 text-(--color-ink-soft)">
        <input
          type="checkbox"
          className="accent-(--color-copper)"
          checked={isReminder}
          onChange={(e) => setIsReminder(e.target.checked)}
        />
        Recordatorio
      </label>
      {isReminder && (
        <input
          name="reminder_at"
          type="datetime-local"
          required
          className="w-full rounded border border-(--color-line) bg-(--color-surface) px-2 py-1 text-xs outline-none focus:border-(--color-copper)"
        />
      )}
      <div className="flex gap-1">
        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-1 rounded bg-(--color-copper) px-2 py-1 text-white transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {saving && <Loader2 size={10} className="animate-spin" />} Guardar
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-(--color-ink-soft) hover:bg-(--color-surface-2)"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
