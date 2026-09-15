'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, MessageSquareQuote, Plus } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { useReorderableList } from '@/components/ui/use-reorderable-list'
import {
  deleteWebTestimonial,
  reorderWebTestimonials,
  setWebTestimonialPublished,
  withdrawWebTestimonialConsent,
} from '@/features/configuracion/actions/web-testimonials-actions'
import type { WebTestimonialsData } from '@/features/configuracion/queries/web-testimonials'
import type { WebTestimonial } from '@/types/database'
import { TestimonialFormDrawer } from './testimonial-form-drawer'
import { TestimonialList } from './testimonial-list'

export function TestimoniosScreen({ data }: { data: WebTestimonialsData }) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()

  const [testimonials, setTestimonials] = useState<WebTestimonial[]>(
    data.testimonials,
  )
  const [modalTestimonial, setModalTestimonial] = useState<
    WebTestimonial | null | undefined
  >(undefined)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [savingOrder, setSavingOrder] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Tras cualquier mutación el padre Server Component vuelve a leer
  // `web_testimonials` y pasa un `data` fresco vía `router.refresh()`; este
  // componente no se remonta, así que hay que resincronizar el estado local
  // con esa lectura nueva. Ajustar el estado durante el render (en vez de en
  // un efecto) evita el re-render en cascada de `react-hooks/set-state-in-effect`.
  const [prevTestimonials, setPrevTestimonials] = useState(data.testimonials)
  if (data.testimonials !== prevTestimonials) {
    setPrevTestimonials(data.testimonials)
    setTestimonials(data.testimonials)
  }

  const { dragIndex, overIndex, onDragStart, onDragOver, onDrop, onDragEnd } =
    useReorderableList(setTestimonials)

  const orderChanged = testimonials.some(
    (t, i) => t.id !== data.testimonials[i]?.id,
  )

  if (data.loadError != null) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Testimonios"
          subtitle="Testimonios del sitio público (public.web_testimonials)."
        />
        <EmptyState
          icon={<AlertTriangle size={28} />}
          title="No se pudo cargar el listado"
          description={data.loadError}
        />
      </div>
    )
  }

  async function handleTogglePublished(testimonial: WebTestimonial) {
    if (!testimonial.is_published) {
      const ok = await confirm(
        'Este texto va a aparecer tal cual en el sitio público. Confirmá que el dueño ya lo validó.',
        { title: 'Publicar testimonio', confirmLabel: 'Publicar' },
      )
      if (!ok) {
        return
      }
    }

    setBusyId(testimonial.id)
    setError(null)
    const res = await setWebTestimonialPublished(
      testimonial.id,
      !testimonial.is_published,
    )
    setBusyId(null)

    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  async function handleWithdraw(testimonial: WebTestimonial) {
    const ok = await confirm(
      `Se va a retirar el consentimiento de «${testimonial.client_name}». El testimonio se despublica y su foto se borra del bucket; quién y cuándo autorizó quedan registrados igual. Esta acción no se puede deshacer, y el testimonio queda de solo lectura (se puede borrar, no volver a publicar).`,
      { title: 'Retirar consentimiento', confirmLabel: 'Retirar' },
    )
    if (!ok) {
      return
    }

    setBusyId(testimonial.id)
    setError(null)
    const res = await withdrawWebTestimonialConsent(testimonial.id)
    setBusyId(null)

    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  async function handleDelete(testimonial: WebTestimonial) {
    const ok = await confirm(
      `Se va a borrar el testimonio de «${testimonial.client_name}». Esta acción no se puede deshacer.`,
      { title: 'Borrar testimonio', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }

    setBusyId(testimonial.id)
    setError(null)
    const res = await deleteWebTestimonial(testimonial.id)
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
    const res = await reorderWebTestimonials(testimonials.map((t) => t.id))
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
        title="Testimonios"
        subtitle="Testimonios del sitio público (public.web_testimonials). Publicar exige el consentimiento completo del cliente."
        action={
          <button
            type="button"
            className="btn btn-copper btn-sm"
            onClick={() => setModalTestimonial(null)}
          >
            <Plus size={14} />
            Nuevo testimonio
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

      {testimonials.length === 0 ? (
        <EmptyState
          icon={<MessageSquareQuote size={28} />}
          title="Todavía no hay testimonios cargados"
          description="Creá el primer testimonio del sitio."
          action={
            <button
              type="button"
              className="btn btn-copper btn-sm"
              onClick={() => setModalTestimonial(null)}
            >
              <Plus size={14} />
              Nuevo testimonio
            </button>
          }
        />
      ) : (
        <TestimonialList
          testimonials={testimonials}
          leadsById={data.leadsById}
          busyId={busyId}
          dragIndex={dragIndex}
          overIndex={overIndex}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onDragEnd={onDragEnd}
          onEdit={setModalTestimonial}
          onTogglePublished={handleTogglePublished}
          onWithdraw={handleWithdraw}
          onDelete={handleDelete}
        />
      )}

      {modalTestimonial !== undefined && (
        <TestimonialFormDrawer
          testimonial={modalTestimonial}
          leadsById={data.leadsById}
          onClose={() => setModalTestimonial(undefined)}
          onSaved={() => {
            setModalTestimonial(undefined)
            router.refresh()
          }}
        />
      )}

      {dialog}
    </div>
  )
}
