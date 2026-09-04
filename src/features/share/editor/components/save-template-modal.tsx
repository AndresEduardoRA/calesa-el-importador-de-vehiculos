'use client'

import { useState } from 'react'
import { Modal } from '@/components/ui/modal'
import type { EditorDoc, ShareTemplateVisibility } from '../types'
import type { TemplateActionResult } from '../actions/template-actions'

const SCOPES: {
  key: ShareTemplateVisibility
  label: string
  description: string
}[] = [
  {
    key: 'private',
    label: 'Privada',
    description: 'Solo vos la ves y la podés usar.',
  },
  {
    key: 'shared',
    label: 'Compartida',
    description: 'Cualquiera del equipo la ve y la puede usar.',
  },
]

/**
 * Modal "Guardar como plantilla". `thumbnail` ya viene generado por
 * `share-editor.tsx` (mismo mecanismo que `renderPng`, a resolución chica)
 * antes de abrir — acá solo se muestra, no se regenera.
 */
export function SaveTemplateModal({
  open,
  onClose,
  doc,
  thumbnail,
  onSave,
}: {
  open: boolean
  onClose: () => void
  doc: EditorDoc
  thumbnail: string
  onSave: (
    name: string,
    visibility: ShareTemplateVisibility,
  ) => Promise<TemplateActionResult>
}) {
  const [name, setName] = useState('')
  const [visibility, setVisibility] =
    useState<ShareTemplateVisibility>('private')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function handleClose() {
    if (saving) {
      return
    }
    setName('')
    setVisibility('private')
    setError(null)
    onClose()
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const result = await onSave(name, visibility)
    setSaving(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setName('')
    setVisibility('private')
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Guardar como plantilla"
      subtitle="Se guarda el documento completo: capas, fondo y formato."
      size="sm"
    >
      <form onSubmit={handleSubmit} className="flex gap-4">
        <div className="w-20 shrink-0">
          <div
            className="overflow-hidden rounded-lg border border-(--color-line) bg-(--color-surface-2)"
            style={{ aspectRatio: doc.width / doc.height }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={thumbnail}
              alt=""
              className="h-full w-full object-cover"
            />
          </div>
          <p className="mt-1 text-center text-[10px] text-(--color-ink-faint)">
            miniatura
          </p>
        </div>

        <div className="min-w-0 flex-1 space-y-3.5">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-(--color-ink-soft)">
              Nombre
            </label>
            <input
              type="text"
              autoFocus
              disabled={saving}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Story oscura con precio grande"
              className="w-full rounded-lg border border-(--color-line) bg-(--color-paper) px-3 py-2 text-sm outline-none focus:border-(--color-copper)"
            />
          </div>

          <div className="space-y-1.5">
            {SCOPES.map((scope) => (
              <button
                key={scope.key}
                type="button"
                disabled={saving}
                onClick={() => setVisibility(scope.key)}
                className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                  visibility === scope.key
                    ? 'border-(--color-copper) bg-(--color-copper-soft)'
                    : 'border-(--color-line) hover:border-(--color-line-strong)'
                }`}
              >
                <span
                  className={`mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded-full border-2 ${
                    visibility === scope.key
                      ? 'border-(--color-copper)'
                      : 'border-(--color-line-strong)'
                  }`}
                >
                  {visibility === scope.key && (
                    <span className="size-1.5 rounded-full bg-(--color-copper)" />
                  )}
                </span>
                <span>
                  <span className="block text-sm font-medium text-(--color-ink)">
                    {scope.label}
                  </span>
                  <span className="mt-0.5 block text-xs text-(--color-ink-faint)">
                    {scope.description}
                  </span>
                </span>
              </button>
            ))}
          </div>

          {error && <p className="text-sm text-(--color-rust)">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              disabled={saving}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving ? 'Guardando…' : 'Guardar plantilla'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
