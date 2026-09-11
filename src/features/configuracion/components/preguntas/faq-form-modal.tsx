'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import {
  createWebFaq,
  updateWebFaq,
} from '@/features/configuracion/actions/web-faqs-actions'
import { WEB_FAQ_CATEGORIES } from '@/features/configuracion/lib/web-faqs-validation'
import type { WebFaq } from '@/types/database'

export function FaqFormModal({
  faq,
  onClose,
  onSaved,
}: {
  /** `null` = alta. Con una fila, edición de esa fila. */
  faq: WebFaq | null
  onClose: () => void
  onSaved: () => void
}) {
  const [question, setQuestion] = useState(faq?.question ?? '')
  const [answer, setAnswer] = useState(faq?.answer ?? '')
  const [category, setCategory] = useState(
    faq?.category ?? WEB_FAQ_CATEGORIES[0].value,
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setError(null)

    const formData = new FormData()
    formData.set('question', question)
    formData.set('answer', answer)
    formData.set('category', category)

    const res = faq
      ? await updateWebFaq(faq.id, formData)
      : await createWebFaq(formData)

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
      title={faq ? 'Editar pregunta' : 'Nueva pregunta'}
      size="lg"
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Pregunta">
          <textarea
            className="input"
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={saving}
            required
          />
        </Field>

        <Field label="Respuesta" hint="Sale tal cual en el sitio, sin editar.">
          <textarea
            className="input"
            rows={5}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            disabled={saving}
            required
          />
        </Field>

        <Field label="Categoría">
          <select
            className="select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            disabled={saving}
          >
            {WEB_FAQ_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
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
