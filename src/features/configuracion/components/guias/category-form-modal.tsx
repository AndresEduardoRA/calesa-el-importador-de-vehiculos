'use client'

import { useState } from 'react'
import { Loader2, Wand2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import {
  createWebArticleCategory,
  updateWebArticleCategory,
} from '@/features/configuracion/actions/web-article-categories-actions'
import { slugifyTitle } from '@/features/configuracion/lib/web-articles-slug'
import type { WebArticleCategory } from '@/types/database'

export function CategoryFormModal({
  category,
  inUse,
  onClose,
  onSaved,
}: {
  /** `null` = alta. Con una fila, edición de esa fila. */
  category: WebArticleCategory | null
  /** Si ya la usa alguna guía — bloquea el campo slug. */
  inUse: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const [label, setLabel] = useState(category?.label ?? '')
  const [slug, setSlug] = useState(category?.slug ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const slugLocked = category != null && inUse

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setError(null)

    const formData = new FormData()
    formData.set('label', label)
    formData.set('slug', slug)

    const res = category
      ? await updateWebArticleCategory(category.id, formData)
      : await createWebArticleCategory(formData)

    setSaving(false)

    if (res.error) {
      setError(res.error)
      return
    }
    onSaved()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={category ? 'Editar categoría' : 'Nueva categoría'}
      size="sm"
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Etiqueta" hint="Lo que lee el visitante del sitio.">
          <input
            className="input"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            disabled={saving}
            required
          />
        </Field>

        <Field
          label="Slug"
          hint={
            slugLocked
              ? 'Ya la usa al menos una guía: no se puede cambiar, cambiarlo rompería lo que el sitio ya haya servido o cacheado con ese valor.'
              : 'Identificador interno — minúsculas, números y guiones simples.'
          }
        >
          <div className="flex gap-2">
            <input
              className="input"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              disabled={saving || slugLocked}
              required
            />
            {!slugLocked && (
              <button
                type="button"
                className="btn btn-ghost btn-sm flex-none"
                onClick={() => setSlug(slugifyTitle(label))}
                disabled={saving || label.trim() === ''}
                title="Sugerir desde la etiqueta"
              >
                <Wand2 size={14} />
              </button>
            )}
          </div>
        </Field>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="btn btn-copper btn-sm"
            disabled={saving}
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Guardar
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={saving}
          >
            Cancelar
          </button>
          {error && (
            <span className="text-sm text-(--color-rust)">{error}</span>
          )}
        </div>
      </form>
    </Modal>
  )
}
