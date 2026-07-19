'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus, Trash2, Pencil } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import type { HelpLink } from '@/types/database'

type ActionResult = { ok?: boolean; error?: string }

export function HelpLinksManager({
  rows,
  onCreate,
  onUpdate,
  onDelete,
}: {
  rows: HelpLink[]
  onCreate: (fd: FormData) => Promise<ActionResult>
  onUpdate: (id: string, fd: FormData) => Promise<ActionResult>
  onDelete: (id: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(fn: () => Promise<ActionResult>, after: () => void) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    after()
    router.refresh()
  }

  return (
    <div className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-semibold">Links de ayuda</h3>
        <button
          onClick={() => setAdding((a) => !a)}
          className="btn btn-ghost btn-sm"
        >
          <Plus size={14} /> Nuevo link
        </button>
      </div>
      <p className="mb-4 max-w-3xl text-xs text-(--color-ink-faint)">
        Accesos globales del botón Ayuda del topbar. Cada usuario puede
        ocultarlos para sí desde el modal; el orden lo define &quot;Orden&quot;.
      </p>

      {adding && (
        <form
          action={(fd) =>
            run(
              () => onCreate(fd),
              () => setAdding(false),
            )
          }
          className="mb-4 grid gap-3 rounded border border-(--color-line) bg-(--color-surface-2) p-4 sm:grid-cols-2"
        >
          <Field label="Nombre *">
            <input name="name" required className="input" />
          </Field>
          <Field
            label="URL *"
            hint="Si no lleva protocolo, se antepone https://"
          >
            <input
              name="url"
              required
              placeholder="https://…"
              className="input"
            />
          </Field>
          <Field label="Orden">
            <input
              name="sort_order"
              type="number"
              defaultValue={rows.length}
              className="input"
            />
          </Field>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="btn btn-copper btn-sm"
            >
              {busy && <Loader2 size={14} className="animate-spin" />} Crear
            </button>
          </div>
        </form>
      )}

      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li
            key={r.id}
            className="rounded border border-(--color-line) px-3 py-2 text-sm"
          >
            {editingId === r.id ? (
              <form
                action={(fd) =>
                  run(
                    () => onUpdate(r.id, fd),
                    () => setEditingId(null),
                  )
                }
                className="grid gap-3 sm:grid-cols-2"
              >
                <Field label="Nombre *">
                  <input
                    name="name"
                    required
                    defaultValue={r.name}
                    className="input"
                  />
                </Field>
                <Field label="URL *">
                  <input
                    name="url"
                    required
                    defaultValue={r.url}
                    className="input"
                  />
                </Field>
                <Field label="Orden">
                  <input
                    name="sort_order"
                    type="number"
                    defaultValue={r.sort_order}
                    className="input"
                  />
                </Field>
                <div className="flex gap-2 sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn btn-copper btn-sm"
                  >
                    {busy && <Loader2 size={14} className="animate-spin" />}{' '}
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="btn btn-ghost btn-sm"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate">
                  <span className="font-medium">{r.name}</span>
                  <span className="ml-2 text-xs text-(--color-ink-faint)">
                    {r.url}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => setEditingId(r.id)}
                    className="text-(--color-ink-faint) hover:text-(--color-copper)"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() =>
                      run(
                        () => onDelete(r.id),
                        () => {},
                      )
                    }
                    disabled={busy}
                    className="text-(--color-ink-faint) hover:text-(--color-rust)"
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
            )}
          </li>
        ))}
        {rows.length === 0 && (
          <li className="text-sm text-(--color-ink-faint)">
            Sin links configurados.
          </li>
        )}
      </ul>

      {error && <p className="mt-3 text-sm text-(--color-rust)">{error}</p>}
    </div>
  )
}
