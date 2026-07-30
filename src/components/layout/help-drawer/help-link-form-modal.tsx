'use client'

import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import type { HelpLink } from '@/types/database'

/**
 * Formulario de link personal en modal, en dos modos: `link === null` crea,
 * `link` presente edita. Los mismos dos campos sirven para ambos, así que se
 * comparte el markup y sólo cambian el título y el submit del padre.
 */
export function HelpLinkFormModal({
  open,
  link,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean
  /** `null` = crear un link nuevo. */
  link: HelpLink | null
  busy: boolean
  onClose: () => void
  onSubmit: (formData: FormData) => void
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={link ? 'Editar link' : 'Nuevo link'}
      size="sm"
    >
      {/* key: reinicia los defaultValue al cambiar de link sin cerrar el modal. */}
      <form key={link?.id ?? 'new'} action={onSubmit} className="grid gap-3">
        <Field label="Nombre *">
          <input
            name="name"
            required
            autoFocus
            defaultValue={link?.name ?? ''}
            className="input"
          />
        </Field>
        <Field label="URL *" hint="Si no lleva protocolo, se antepone https://">
          <input
            name="url"
            required
            placeholder="https://…"
            defaultValue={link?.url ?? ''}
            className="input"
          />
        </Field>
        <div className="mt-1 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="btn btn-copper btn-sm"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}{' '}
            {link ? 'Guardar' : 'Crear'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
