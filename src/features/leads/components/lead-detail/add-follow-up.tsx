'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { MessageSquarePlus, Plus, Loader2 } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { followUpTypeLabel } from '@/lib/utils'
import { localInputToISO } from '@/lib/dates'
import { isRichTextEmpty } from '@/lib/rich-text'
import type { FollowUpType } from '@/types/database'
import type { ActionResult } from '@/features/leads/types'
import { FOLLOW_UP_ICON } from '@/features/leads/lib/follow-up-format'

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

export function AddFollowUp({
  action,
  refresh = true,
  compact = false,
  block = false,
  label,
}: {
  action: (fd: FormData) => Promise<ActionResult>
  /**
   * Si al guardar hay que refrescar la ruta. Default `true`, el
   * comportamiento de siempre. Quien lo usa desde una card de listado con
   * scroll infinito lo pasa en `false`: un `router.refresh()` ahí tira el
   * acumulador de lotes cargados y la posición de scroll — ver
   * `toggleLeadFavorite` para el mismo motivo aplicado al favorito.
   */
  refresh?: boolean
  /** Trigger ícono-solo, para caber en el cluster de acciones de una card. */
  compact?: boolean
  /**
   * Trigger primario de ancho completo, para el pie del carril de decisión de
   * `LeadListCard`. Excluyente con `compact`, que gana si se pasan los dos.
   * Sólo cambia el disparador: el modal y el guardado son los mismos.
   */
  block?: boolean
  /** Reemplaza el texto fijo "Registrar seguimiento" de la variante `block`. */
  label?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reminder, setReminder] = useState(false)
  const [selectedType, setSelectedType] = useState<FollowUpType>('call')
  const [detailHtml, setDetailHtml] = useState('')

  function close() {
    setOpen(false)
    setReminder(false)
    setSelectedType('call')
    setDetailHtml('')
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    const fd = new FormData(e.currentTarget)
    fd.set('type', selectedType)
    fd.set('detail', isRichTextEmpty(detailHtml) ? '' : detailHtml)
    fd.set('detail_format', 'html')
    const ra = fd.get('reminder_at')
    if (typeof ra === 'string' && ra) {
      fd.set('reminder_at', localInputToISO(ra) ?? ra)
    }
    try {
      const res = await action(fd)
      if (res.error) {
        toast.error(res.error)
        return
      }
      toast.success('Contacto registrado')
      close()
      if (refresh) {
        router.refresh()
      }
    } catch {
      toast.error('No se pudo guardar: revisá tu conexión.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Registrar contacto"
          className="btn btn-icon"
        >
          <MessageSquarePlus size={15} />
          <span className="sr-only">Registrar contacto</span>
        </button>
      ) : block ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn btn-copper w-full justify-center gap-2"
        >
          <Plus size={14} /> {label ?? 'Registrar seguimiento'}
        </button>
      ) : (
        <button onClick={() => setOpen(true)} className="btn btn-copper btn-sm">
          <Plus size={14} /> Registrar contacto
        </button>
      )}

      <Modal open={open} onClose={close} title="Registrar contacto">
        <form onSubmit={submit} className="space-y-4">
          {/* Tipo — botones visuales */}
          <div>
            <p className="label mb-2">Tipo de contacto</p>
            <div className="flex flex-wrap gap-2">
              {(
                Object.entries(followUpTypeLabel) as [FollowUpType, string][]
              ).map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSelectedType(v)}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                    selectedType === v
                      ? 'border-(--color-copper) bg-(--color-copper) text-white'
                      : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) hover:border-(--color-copper)'
                  }`}
                >
                  {FOLLOW_UP_ICON[v]} {l}
                </button>
              ))}
            </div>
          </div>

          <Field label="Resumen *">
            <input
              name="summary"
              required
              className="input"
              placeholder="¿Qué pasó en este contacto?"
              autoFocus
            />
          </Field>

          <Field label="Detalle (opcional)">
            <RichTextEditor
              value={detailHtml}
              onChange={setDetailHtml}
              placeholder="Información adicional, compromisos, próximos pasos…"
              ariaLabel="Detalle del contacto"
            />
          </Field>

          <div className="flex items-center gap-4">
            <Field label="Visibilidad">
              <select
                name="visibility"
                className="select"
                defaultValue="private"
              >
                <option value="private">Privada</option>
                <option value="public">Pública</option>
              </select>
            </Field>

            <label className="flex items-center gap-2 text-sm cursor-pointer pt-5">
              <input
                type="checkbox"
                name="is_reminder"
                checked={reminder}
                onChange={(e) => setReminder(e.target.checked)}
                className="rounded"
              />
              <span>Recordatorio</span>
            </label>
          </div>

          {reminder && (
            <Field label="Fecha y hora del recordatorio">
              <input
                name="reminder_at"
                type="datetime-local"
                required
                className="input"
              />
            </Field>
          )}

          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={14} className="animate-spin" />} Guardar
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
