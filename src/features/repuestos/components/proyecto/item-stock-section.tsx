'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import { Loader2, Package } from 'lucide-react'
import { fmtDate } from '@/lib/dates'
import { MAX_NOTE, validateSurplusNote } from '../../lib/stock'
import type { ItemActionResult, ProjectItem } from '../../types'

/**
 * El stock de un repuesto en su drawer (B8, decisión #6 de §14):
 *
 *  · si **está en stock**: desde cuándo y por qué (la nota que se pidió al pasarlo),
 *    con un enlace a `/repuestos/stock`, donde se reasigna o se vende suelto;
 *  · si no, y se puede editar: **«Pasar a stock»**, que pide una **nota
 *    obligatoria** (por qué sobra). Sale de `/repuestos` por defecto y no cuenta en
 *    el estado del proyecto; **su precio y sus compras siguen contando en el margen**
 *    hasta que lo muevas o vacíes el precio.
 *
 * Pasar a stock pide `parts.project.write` (la RPC lo vuelve a exigir). Presentacional:
 * la llamada es de `ProjectWorkspace`.
 */
export function ItemStockSection({
  item,
  canEdit,
  onMark,
}: {
  item: ProjectItem
  canEdit: boolean
  onMark: (itemId: string, note: string) => Promise<ItemActionResult>
}) {
  const noteId = useId()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (item.surplusAt) {
    return (
      <section
        aria-label="Stock"
        data-stock-section="in-stock"
        className="space-y-1.5 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2.5 text-[13px]"
      >
        <p className="m-0 flex items-center gap-2 font-medium text-(--color-ink)">
          <Package
            size={14}
            aria-hidden
            className="text-(--color-copper-ink)"
          />
          En stock desde {fmtDate(item.surplusAt)}
        </p>
        <p className="m-0 whitespace-pre-wrap text-(--color-ink-soft)">
          {item.surplusNote}
        </p>
        <p className="m-0 text-[12px]">
          <Link
            href="/repuestos/stock"
            className="text-(--color-ink-soft) underline-offset-2 hover:text-(--color-copper) hover:underline"
          >
            Ver en Stock: reasignarlo o venderlo suelto
          </Link>
        </p>
      </section>
    )
  }

  if (!canEdit) {
    return null
  }

  async function submit() {
    const checked = validateSurplusNote(note)
    if (!checked.ok) {
      setError(checked.error)
      return
    }
    setPending(true)
    setError(null)
    const result = await onMark(item.id, checked.note)
    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setOpen(false)
    setNote('')
  }

  return (
    <section aria-label="Stock" data-stock-section="available">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn btn-sm"
        >
          <Package size={13} aria-hidden /> Pasar a stock
        </button>
      ) : (
        <form
          className="space-y-2 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2.5"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <label
            htmlFor={noteId}
            className="block text-[12px] text-(--color-ink-soft)"
          >
            ¿Por qué pasa a stock? * (obligatorio)
          </label>
          <textarea
            id={noteId}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={MAX_NOTE}
            rows={2}
            disabled={pending}
            className="input w-full"
          />
          <p className="m-0 text-[11.5px] text-(--color-ink-faint)">
            Sale de la hoja de pedidos y no cuenta en el estado del proyecto. Su
            precio y sus compras siguen contando en el margen hasta que se
            reasigne, se venda o vacíes el precio.
          </p>
          {error && (
            <p
              role="alert"
              className="m-0 rounded-md border border-(--color-rust)/40 bg-(--color-rust)/10 px-3 py-2 text-[12.5px] text-(--color-rust-ink)"
            >
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setError(null)
              }}
              disabled={pending}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pending || note.trim() === ''}
              className="btn btn-copper btn-sm"
            >
              {pending && <Loader2 size={13} className="animate-spin" />}
              Pasar a stock
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
