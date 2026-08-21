'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Pencil } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { followUpTypeLabel } from '@/lib/utils'
import { localInputToISO, instantToLocalInput } from '@/lib/dates'
import { isRichTextEmpty, plainTextToHtml } from '@/lib/rich-text'
import type { FollowUp, FollowUpType } from '@/types/database'
import type { ActionResult } from '@/features/leads/types'
import { FOLLOW_UP_ICON } from '@/features/leads/lib/follow-up-format'

type EditableFollowUp = Pick<
  FollowUp,
  | 'type'
  | 'summary'
  | 'detail'
  | 'detail_format'
  | 'is_reminder'
  | 'reminder_at'
>

// ProseMirror pesa: fuera del bundle inicial, se carga al abrir el modal.
const RichTextEditor = dynamic(
  () =>
    import('@/components/ui/rich-text-editor').then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="h-28 animate-pulse rounded-lg bg-(--color-surface-2)" />
    ),
  },
)

/**
 * Un seguimiento guardado antes del editor rico (`detail_format = 'text'`)
 * entra al editor convertido a HTML: `plainTextToHtml` escapa el contenido, así
 * que un detalle con `<` o con saltos de línea se conserva tal cual.
 */
function initialDetailHtml(followUp: EditableFollowUp): string {
  if (followUp.detail == null) {
    return ''
  }
  return followUp.detail_format === 'html'
    ? followUp.detail
    : plainTextToHtml(followUp.detail)
}

export function EditFollowUpButton({
  followUp,
  onUpdate,
}: {
  followUp: EditableFollowUp
  onUpdate: (fd: FormData) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reminder, setReminder] = useState(followUp.is_reminder ?? false)
  const [selectedType, setSelectedType] = useState<FollowUpType>(
    followUp.type as FollowUpType,
  )
  const [detailHtml, setDetailHtml] = useState(() =>
    initialDetailHtml(followUp),
  )

  function close() {
    setOpen(false)
    setReminder(followUp.is_reminder ?? false)
    setSelectedType(followUp.type as FollowUpType)
    setDetailHtml(initialDetailHtml(followUp))
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    const fd = new FormData(e.currentTarget)
    fd.set('type', selectedType)
    fd.set('detail', isRichTextEmpty(detailHtml) ? '' : detailHtml)
    fd.set('detail_format', 'html')
    if (reminder) {
      fd.set('is_reminder', 'on')
    }
    const ra = fd.get('reminder_at')
    if (typeof ra === 'string' && ra) {
      fd.set('reminder_at', localInputToISO(ra) ?? ra)
    }
    const res = await onUpdate(fd)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Seguimiento actualizado')
    close()
    router.refresh()
  }

  const ALL_TYPES: FollowUpType[] = [
    'call',
    'whatsapp',
    'email',
    'meeting',
    'visit',
    'note',
    'other',
  ]

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-(--color-ink-faint) hover:text-(--color-copper)"
        title="Editar seguimiento"
      >
        <Pencil size={13} />
      </button>

      <Modal open={open} onClose={close} title="Editar seguimiento" size="sm">
        <form onSubmit={submit} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {ALL_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedType(t)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                  selectedType === t
                    ? 'border-(--color-copper) bg-(--color-copper) text-white'
                    : 'border-(--color-line) text-(--color-ink-soft) hover:border-(--color-copper)'
                }`}
              >
                {FOLLOW_UP_ICON[t]}
                {followUpTypeLabel[t]}
              </button>
            ))}
          </div>

          <Field label="Resumen">
            <input
              name="summary"
              type="text"
              className="input"
              defaultValue={followUp.summary}
              required
              placeholder="Resumen del contacto…"
            />
          </Field>

          <Field label="Detalle (opcional)">
            <RichTextEditor
              value={detailHtml}
              onChange={setDetailHtml}
              placeholder="Detalles adicionales…"
              ariaLabel="Detalle del seguimiento"
            />
          </Field>

          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={reminder}
              onChange={(e) => setReminder(e.target.checked)}
            />
            Es un recordatorio
          </label>

          {reminder && (
            <Field label="Fecha y hora del recordatorio">
              <input
                name="reminder_at"
                type="datetime-local"
                className="input"
                required
                defaultValue={instantToLocalInput(followUp.reminder_at)}
              />
            </Field>
          )}

          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={13} className="animate-spin" />} Guardar
            </button>
            <button
              type="button"
              onClick={close}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </form>
      </Modal>
    </>
  )
}
