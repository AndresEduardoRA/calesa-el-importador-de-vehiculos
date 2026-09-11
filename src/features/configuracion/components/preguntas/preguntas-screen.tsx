'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, HelpCircle, Plus } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { useReorderableList } from '@/components/ui/use-reorderable-list'
import {
  deleteWebFaq,
  reorderWebFaqs,
  setWebFaqPublished,
} from '@/features/configuracion/actions/web-faqs-actions'
import type { WebFaqsData } from '@/features/configuracion/queries/web-faqs'
import type { WebFaq } from '@/types/database'
import { FaqFormModal } from './faq-form-modal'
import { FaqList } from './faq-list'

export function PreguntasScreen({ data }: { data: WebFaqsData }) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()

  const [faqs, setFaqs] = useState<WebFaq[]>(data.faqs)
  const [modalFaq, setModalFaq] = useState<WebFaq | null | undefined>(undefined)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [savingOrder, setSavingOrder] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Tras cualquier mutación (crear/editar/publicar/borrar/reordenar) el padre
  // Server Component vuelve a leer `web_faqs` y pasa un `data` fresco vía
  // `router.refresh()`; este componente no se remonta, así que hay que
  // resincronizar el estado local con esa lectura nueva. Ajustar el estado
  // durante el render (en vez de en un efecto) evita el re-render en cascada
  // que marca `react-hooks/set-state-in-effect`.
  const [prevFaqs, setPrevFaqs] = useState(data.faqs)
  if (data.faqs !== prevFaqs) {
    setPrevFaqs(data.faqs)
    setFaqs(data.faqs)
  }

  const { dragIndex, overIndex, onDragStart, onDragOver, onDrop, onDragEnd } =
    useReorderableList(setFaqs)

  const orderChanged = faqs.some((f, i) => f.id !== data.faqs[i]?.id)

  if (data.loadError != null) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Preguntas frecuentes"
          subtitle="FAQs del sitio público (public.web_faqs)."
        />
        <EmptyState
          icon={<AlertTriangle size={28} />}
          title="No se pudo cargar el listado"
          description={data.loadError}
        />
      </div>
    )
  }

  async function handleTogglePublished(faq: WebFaq) {
    if (!faq.is_published) {
      const ok = await confirm(
        'Este texto va a aparecer tal cual en el sitio público. Confirmá que el dueño ya lo validó.',
        { title: 'Publicar pregunta', confirmLabel: 'Publicar' },
      )
      if (!ok) {
        return
      }
    }

    setBusyId(faq.id)
    setError(null)
    const res = await setWebFaqPublished(faq.id, !faq.is_published)
    setBusyId(null)

    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  async function handleDelete(faq: WebFaq) {
    const ok = await confirm(
      `Se va a borrar la pregunta «${faq.question}». Esta acción no se puede deshacer.`,
      { title: 'Borrar pregunta', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }

    setBusyId(faq.id)
    setError(null)
    const res = await deleteWebFaq(faq.id)
    setBusyId(null)

    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  async function handleSaveOrder() {
    setSavingOrder(true)
    setError(null)
    const res = await reorderWebFaqs(faqs.map((f) => f.id))
    setSavingOrder(false)

    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Preguntas frecuentes"
        subtitle="FAQs del sitio público (public.web_faqs). Publicar exige que el dueño haya validado el texto."
        action={
          <button
            type="button"
            className="btn btn-copper btn-sm"
            onClick={() => setModalFaq(null)}
          >
            <Plus size={14} />
            Nueva pregunta
          </button>
        }
      />

      {error && (
        <p className="rounded-lg border border-(--color-rust) bg-(--color-surface) px-4 py-3 text-sm text-(--color-rust-ink)">
          {error}
        </p>
      )}

      {orderChanged && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="btn btn-copper btn-sm"
            onClick={handleSaveOrder}
            disabled={savingOrder}
          >
            Guardar orden
          </button>
          <span className="text-sm text-(--color-ink-faint)">
            El orden cambió y todavía no se guardó.
          </span>
        </div>
      )}

      {faqs.length === 0 ? (
        <EmptyState
          icon={<HelpCircle size={28} />}
          title="Todavía no hay preguntas cargadas"
          description="Creá la primera pregunta frecuente del sitio."
          action={
            <button
              type="button"
              className="btn btn-copper btn-sm"
              onClick={() => setModalFaq(null)}
            >
              <Plus size={14} />
              Nueva pregunta
            </button>
          }
        />
      ) : (
        <FaqList
          faqs={faqs}
          busyId={busyId}
          dragIndex={dragIndex}
          overIndex={overIndex}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onDragEnd={onDragEnd}
          onEdit={setModalFaq}
          onTogglePublished={handleTogglePublished}
          onDelete={handleDelete}
        />
      )}

      {modalFaq !== undefined && (
        <FaqFormModal
          faq={modalFaq}
          onClose={() => setModalFaq(undefined)}
          onSaved={() => {
            setModalFaq(undefined)
            router.refresh()
          }}
        />
      )}

      {dialog}
    </div>
  )
}
