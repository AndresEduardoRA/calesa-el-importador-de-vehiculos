'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Loader2, X, Tag, Check } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import type { LeadTag } from '@/types/database'
import { assignTagToLead, unassignTagFromLead } from '@/features/leads/actions'
import { createMyTag } from '@/features/perfil/actions/tag-actions'

const PRESET_COLORS = [
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#3b82f6',
  '#06b6d4',
  '#64748b',
  '#a16207',
]

function ColorPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (c: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {PRESET_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className="h-5 w-5 rounded-full border-2 transition-transform hover:scale-110"
          style={{
            background: c,
            borderColor: value === c ? '#000' : 'transparent',
          }}
        />
      ))}
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-5 w-7 cursor-pointer rounded border border-(--color-line) p-0"
      />
    </div>
  )
}

export function LeadTagsPanel({
  leadId,
  myTags,
  assignedTagIds: initialAssigned,
}: {
  leadId: string
  myTags: LeadTag[]
  assignedTagIds: string[]
}) {
  const router = useRouter()
  const [assigned, setAssigned] = useState(new Set(initialAssigned))
  const [tags, setTags] = useState(myTags)
  const [busy, setBusy] = useState<string | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState(PRESET_COLORS[0]!)
  const [creating, setCreating] = useState(false)

  async function toggle(tagId: string) {
    setBusy(tagId)
    if (assigned.has(tagId)) {
      const res = await unassignTagFromLead(leadId, tagId)
      if (res.error) {
        toast.error(res.error)
        setBusy(null)
        return
      }
      setAssigned((prev) => {
        const s = new Set(prev)
        s.delete(tagId)
        return s
      })
    } else {
      const res = await assignTagToLead(leadId, tagId)
      if (res.error) {
        toast.error(res.error)
        setBusy(null)
        return
      }
      setAssigned((prev) => new Set([...prev, tagId]))
    }
    setBusy(null)
    router.refresh()
  }

  async function handleCreateAndAssign(e: React.FormEvent) {
    e.preventDefault()
    if (!newName.trim()) {
      return
    }
    setCreating(true)
    const res = await createMyTag(newName.trim(), newColor)
    if (!res.ok) {
      toast.error(res.error)
      setCreating(false)
      return
    }
    toast.success('Etiqueta creada')
    setCreating(false)
    setCreateOpen(false)
    setNewName('')
    setNewColor(PRESET_COLORS[0]!)
    setPickerOpen(false)
    router.refresh()
  }

  const assignedTags = tags.filter((t) => assigned.has(t.id))

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Tag size={14} className="text-(--color-copper)" />
        <p className="text-xs font-medium text-(--color-ink-soft) uppercase tracking-wide">
          Mis etiquetas
        </p>
      </div>

      {assignedTags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {assignedTags.map((tag) => (
            <span
              key={tag.id}
              className="group inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
              style={{
                background: `${tag.color}20`,
                color: tag.color,
                border: `1px solid ${tag.color}`,
              }}
            >
              {tag.name}
              <button
                type="button"
                onClick={() => toggle(tag.id)}
                disabled={busy === tag.id}
                className="opacity-60 hover:opacity-100"
                aria-label={`Quitar etiqueta ${tag.name}`}
              >
                {busy === tag.id ? (
                  <Loader2 size={10} className="animate-spin" />
                ) : (
                  <X size={10} />
                )}
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-xs text-(--color-ink-faint)">
          Sin etiquetas asignadas.
        </p>
      )}

      <button
        type="button"
        onClick={() => setPickerOpen(true)}
        className="btn btn-ghost btn-sm text-xs"
      >
        <Plus size={12} /> Asignar etiqueta
      </button>

      {/* Picker de etiquetas */}
      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Mis etiquetas"
        size="sm"
      >
        <div className="space-y-3">
          {tags.length === 0 ? (
            <p className="text-sm text-(--color-ink-faint)">
              No tienes etiquetas aún.
            </p>
          ) : (
            <div className="max-h-60 space-y-1 overflow-y-auto">
              {tags.map((tag) => {
                const isAssigned = assigned.has(tag.id)
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggle(tag.id)}
                    disabled={busy === tag.id}
                    className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-sm hover:bg-(--color-surface-2) disabled:opacity-60"
                  >
                    {busy === tag.id ? (
                      <Loader2
                        size={13}
                        className="animate-spin text-(--color-ink-faint)"
                      />
                    ) : isAssigned ? (
                      <Check size={13} className="text-pine" />
                    ) : (
                      <span className="w-[13px]" />
                    )}
                    <span
                      className="rounded-full px-2 py-0.5 text-xs font-medium"
                      style={{
                        background: `${tag.color}20`,
                        color: tag.color,
                        border: `1px solid ${tag.color}`,
                      }}
                    >
                      {tag.name}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          <div className="border-t border-(--color-line) pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="btn btn-ghost btn-sm w-full justify-start text-xs"
            >
              <Plus size={12} /> Crear nueva etiqueta
            </button>
          </div>
        </div>
      </Modal>

      {/* Crear etiqueta rápida */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nueva etiqueta"
        size="sm"
      >
        <form onSubmit={handleCreateAndAssign} className="space-y-4">
          <Field label="Nombre *">
            <input
              autoFocus
              required
              className="input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ej. VIP, Urgente…"
              maxLength={50}
            />
          </Field>
          <div>
            <p className="label mb-2">Color</p>
            <ColorPicker value={newColor} onChange={setNewColor} />
          </div>
          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="submit"
              disabled={creating}
              className="btn btn-copper btn-sm"
            >
              {creating && <Loader2 size={14} className="animate-spin" />} Crear
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
