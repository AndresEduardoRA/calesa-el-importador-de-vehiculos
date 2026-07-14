'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import {
  createMyHelpLink,
  updateMyHelpLink,
  deleteMyHelpLink,
  setGlobalLinkHidden,
} from '@/lib/layout/help-link-actions'
import type { HelpLink } from '@/types/database'

type ActionResult = { ok?: boolean; error?: string }

/**
 * Botón Ayuda del topbar + modal de links. Disponible en todas las
 * perspectivas y modos (incluido live). `links` ya viene mezclado por la RLS
 * (globales + personales del usuario) y ordenado por sort_order; `hiddenIds`
 * son los globales que este usuario ocultó (filas en help_link_hidden).
 */
export function HelpButton({
  links,
  hiddenIds,
}: {
  links: HelpLink[]
  hiddenIds: string[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [manage, setManage] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const hidden = useMemo(() => new Set(hiddenIds), [hiddenIds])
  const globals = links.filter((l) => l.owner_id === null)
  const personal = links.filter((l) => l.owner_id !== null)
  const visible = links.filter((l) => l.owner_id !== null || !hidden.has(l.id))

  async function run(
    fn: () => Promise<ActionResult>,
    okMsg: string,
    after?: () => void,
  ) {
    setBusy(true)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(okMsg)
    after?.()
    router.refresh()
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Ayuda"
        className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-(--color-line-strong) bg-(--color-surface) text-foreground transition-colors hover:bg-(--color-surface-2)"
      >
        <HelpCircle size={18} />
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title="Ayuda" size="md">
        {visible.length > 0 ? (
          <ul className="space-y-1.5">
            {visible.map((l) => (
              <li key={l.id}>
                <a
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded border border-(--color-line) px-3 py-2 text-sm transition-colors hover:border-(--color-copper)/60 hover:text-(--color-copper)"
                >
                  <span className="truncate">{l.name}</span>
                  <ExternalLink
                    size={14}
                    className="shrink-0 text-(--color-ink-faint)"
                  />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-(--color-ink-faint)">
            Sin links de ayuda.
          </p>
        )}

        <button
          type="button"
          onClick={() => setManage((m) => !m)}
          className="btn btn-ghost btn-sm mt-4"
        >
          {manage ? 'Ocultar personalización' : 'Personalizar'}
        </button>

        {manage && (
          <div className="mt-3 space-y-5">
            {/* Globales: ocultar/mostrar (no desaparecen de esta lista) */}
            <div>
              <p className="mb-2 text-xs font-semibold tracking-wide uppercase text-(--color-ink-soft)">
                Links globales
              </p>
              <ul className="space-y-1.5">
                {globals.map((l) => {
                  const isHidden = hidden.has(l.id)
                  return (
                    <li
                      key={l.id}
                      className={`flex items-center justify-between gap-3 rounded border border-(--color-line) px-3 py-2 text-sm ${
                        isHidden ? 'opacity-40' : ''
                      }`}
                    >
                      <span className="truncate">{l.name}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          run(
                            () => setGlobalLinkHidden(l.id, !isHidden),
                            isHidden ? 'Link visible' : 'Link oculto',
                          )
                        }
                        aria-label={isHidden ? 'Mostrar link' : 'Ocultar link'}
                        className="shrink-0 text-(--color-ink-faint) hover:text-(--color-copper)"
                      >
                        {isHidden ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </li>
                  )
                })}
                {globals.length === 0 && (
                  <li className="text-sm text-(--color-ink-faint)">
                    Sin links globales.
                  </li>
                )}
              </ul>
            </div>

            {/* Personales: crear / editar / borrar */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold tracking-wide uppercase text-(--color-ink-soft)">
                  Mis links
                </p>
                <button
                  type="button"
                  onClick={() => setAdding((a) => !a)}
                  className="btn btn-ghost btn-sm"
                >
                  <Plus size={14} /> Agregar
                </button>
              </div>

              {adding && (
                <form
                  action={(fd) =>
                    run(
                      () => createMyHelpLink(fd),
                      'Link creado',
                      () => setAdding(false),
                    )
                  }
                  className="mb-3 grid gap-3 rounded border border-(--color-line) bg-(--color-surface-2) p-4"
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
                  <div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="btn btn-copper btn-sm"
                    >
                      {busy && <Loader2 size={14} className="animate-spin" />}{' '}
                      Crear
                    </button>
                  </div>
                </form>
              )}

              <ul className="space-y-1.5">
                {personal.map((l) => (
                  <li
                    key={l.id}
                    className="rounded border border-(--color-line) px-3 py-2 text-sm"
                  >
                    {editingId === l.id ? (
                      <form
                        action={(fd) =>
                          run(
                            () => updateMyHelpLink(l.id, fd),
                            'Link actualizado',
                            () => setEditingId(null),
                          )
                        }
                        className="grid gap-3"
                      >
                        <Field label="Nombre *">
                          <input
                            name="name"
                            required
                            defaultValue={l.name}
                            className="input"
                          />
                        </Field>
                        <Field label="URL *">
                          <input
                            name="url"
                            required
                            defaultValue={l.url}
                            className="input"
                          />
                        </Field>
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            disabled={busy}
                            className="btn btn-copper btn-sm"
                          >
                            {busy && (
                              <Loader2 size={14} className="animate-spin" />
                            )}{' '}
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
                        <span className="min-w-0">
                          <span className="font-medium">{l.name}</span>
                          <span className="ml-2 text-xs text-(--color-ink-faint)">
                            {l.url}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingId(l.id)}
                            className="text-(--color-ink-faint) hover:text-(--color-copper)"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              run(
                                () => deleteMyHelpLink(l.id),
                                'Link eliminado',
                              )
                            }
                            className="text-(--color-ink-faint) hover:text-(--color-rust)"
                          >
                            <Trash2 size={14} />
                          </button>
                        </span>
                      </div>
                    )}
                  </li>
                ))}
                {personal.length === 0 && !adding && (
                  <li className="text-sm text-(--color-ink-faint)">
                    Sin links propios.
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
