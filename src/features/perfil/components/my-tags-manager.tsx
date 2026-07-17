'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Loader2, Pencil, Trash2 } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { ColorPicker, TAG_PRESET_COLORS } from '@/components/ui/color-picker'
import { TagPill } from '@/components/ui/tag-pill'
import type { LeadTag } from '@/types/database'
import {
  createMyTag,
  updateMyTag,
  deleteMyTag,
} from '@/features/perfil/actions/tag-actions'

export function MyTagsManager({ initialTags }: { initialTags: LeadTag[] }) {
  const router = useRouter()
  const [tags, setTags] = useState(initialTags)
  const [createOpen, setCreateOpen] = useState(false)
  const [editTag, setEditTag] = useState<LeadTag | null>(null)
  const [deleteTag, setDeleteTag] = useState<LeadTag | null>(null)
  const [name, setName] = useState('')
  const [color, setColor] = useState(TAG_PRESET_COLORS[0]!)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)

  function openCreate() {
    setName('')
    setColor(TAG_PRESET_COLORS[0]!)
    setCreateOpen(true)
  }

  function openEdit(tag: LeadTag) {
    setName(tag.name)
    setColor(tag.color)
    setEditTag(tag)
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      return
    }
    setSaving(true)
    const res = await createMyTag(name.trim(), color)
    setSaving(false)
    if (!res.ok) {
      toast.error(res.error)
      return
    }
    toast.success('Etiqueta creada')
    setCreateOpen(false)
    router.refresh()
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault()
    if (!editTag || !name.trim()) {
      return
    }
    setSaving(true)
    const res = await updateMyTag(editTag.id, name.trim(), color)
    setSaving(false)
    if (!res.ok) {
      toast.error(res.error)
      return
    }
    toast.success('Etiqueta actualizada')
    setTags((prev) =>
      prev.map((t) =>
        t.id === editTag.id ? { ...t, name: name.trim(), color } : t,
      ),
    )
    setEditTag(null)
    router.refresh()
  }

  async function handleDelete() {
    if (!deleteTag) {
      return
    }
    setDeleting(true)
    const res = await deleteMyTag(deleteTag.id)
    setDeleting(false)
    if (!res.ok) {
      toast.error(res.error)
      return
    }
    toast.success('Etiqueta eliminada')
    setTags((prev) => prev.filter((t) => t.id !== deleteTag.id))
    setDeleteTag(null)
    router.refresh()
  }

  return (
    <div className="space-y-4">
      {tags.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">
          No tienes etiquetas. Crea la primera para organizar tus leads.
        </p>
      ) : (
        <ul className="space-y-2">
          {tags.map((tag) => (
            <li
              key={tag.id}
              className="flex items-center gap-3 rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2"
            >
              <TagPill
                tag={tag}
                className="inline-flex items-center gap-1 px-2.5 py-0.5"
              />
              <span className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEdit(tag)}
                  className="rounded p-1 text-(--color-ink-faint) hover:text-(--color-copper)"
                  title="Editar"
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTag(tag)}
                  className="rounded p-1 text-(--color-ink-faint) hover:text-(--color-rust)"
                  title="Eliminar"
                >
                  <Trash2 size={13} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={openCreate}
        className="btn btn-ghost btn-sm"
      >
        <Plus size={14} /> Nueva etiqueta
      </button>

      {/* Crear */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nueva etiqueta"
        size="sm"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Nombre *">
            <input
              autoFocus
              required
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. VIP, Interesado, Pendiente…"
              maxLength={50}
            />
          </Field>
          <div>
            <p className="label mb-2">Color</p>
            <ColorPicker value={color} onChange={setColor} />
          </div>
          <div className="flex gap-2 border-t border-(--color-line) pt-3">
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={14} className="animate-spin" />} Crear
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

      {/* Editar */}
      <Modal
        open={editTag !== null}
        onClose={() => setEditTag(null)}
        title="Editar etiqueta"
        size="sm"
      >
        <form onSubmit={handleUpdate} className="space-y-4">
          <Field label="Nombre *">
            <input
              autoFocus
              required
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre de la etiqueta"
              maxLength={50}
            />
          </Field>
          <div>
            <p className="label mb-2">Color</p>
            <ColorPicker value={color} onChange={setColor} />
          </div>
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
              onClick={() => setEditTag(null)}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirmar eliminar */}
      <Modal
        open={deleteTag !== null}
        onClose={() => setDeleteTag(null)}
        title="Eliminar etiqueta"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-(--color-ink-soft)">
            ¿Eliminar la etiqueta{' '}
            <strong className="text-(--color-ink)">{deleteTag?.name}</strong>?
            Se quitará de todos los leads donde esté asignada.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="btn btn-sm bg-(--color-rust) text-white hover:opacity-90 disabled:opacity-60"
            >
              {deleting ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Trash2 size={14} />
              )}
              Eliminar
            </button>
            <button
              type="button"
              onClick={() => setDeleteTag(null)}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
