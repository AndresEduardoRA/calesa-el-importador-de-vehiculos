'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { Switch } from '@/components/ui/switch'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  ColorPicker,
  TAG_PRESET_COLORS,
  isLegibleOriginColor,
} from '@/components/ui/color-picker'
import { LeadOriginIconPicker } from './lead-origin-icon-picker'
import { getLeadOriginIcon } from '@/features/leads/lib/lead-origin-icons'
import {
  createLeadOrigin,
  updateLeadOrigin,
  deleteLeadOrigin,
  reorderLeadOrigins,
} from '@/features/leads/lead-origin-actions'
import { fetchLeadOrigins } from '@/features/leads/queries/lead-origins.client'
import type { LeadOriginRow } from '@/types/database'

/** z-index: por encima del Modal del formulario de lead (9999, el default). */
const Z_INDEX = 10000

/**
 * Deriva una `key` a partir del label: minúsculas, sin acentos, separadas por
 * `_`. Calco de `roleKeyFromName` (`configuracion/lib/roles-ui.ts`),
 * reimplementado acá para no invertir la dirección de dependencia hacia esa
 * feature. Solo es una sugerencia editable mientras no se toque la clave a
 * mano — una vez creado el origen, la clave ya no se puede tocar nunca.
 */
function leadOriginKeyFromLabel(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
}

interface OriginForm {
  /** `null` = creación. */
  id: string | null
  key: string
  keyTouched: boolean
  label: string
  color: string
  icon_name: string
  is_active: boolean
}

function emptyForm(): OriginForm {
  return {
    id: null,
    key: '',
    keyTouched: false,
    label: '',
    color: TAG_PRESET_COLORS.find(isLegibleOriginColor) ?? '#6366f1',
    icon_name: 'Tag',
    is_active: true,
  }
}

function formFromOrigin(o: LeadOriginRow): OriginForm {
  return {
    id: o.id,
    key: o.key,
    keyTouched: true,
    label: o.label,
    color: o.color,
    icon_name: o.icon_name,
    is_active: o.is_active,
  }
}

export function ManageLeadOriginsModal({
  open,
  onClose,
  origins,
  onChanged,
}: {
  open: boolean
  onClose: () => void
  origins: LeadOriginRow[]
  onChanged: (origins: LeadOriginRow[]) => void
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [form, setForm] = useState<OriginForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{
    message: string
    hint: string | null
    archivedId: string | null
  } | null>(null)

  const set = <K extends keyof OriginForm>(k: K, val: OriginForm[K]) =>
    setForm((f) => (f ? { ...f, [k]: val } : f))

  function changeLabel(next: string) {
    set('label', next)
    if (!form?.keyTouched) {
      set('key', leadOriginKeyFromLabel(next))
    }
  }

  /**
   * Cada mutación exitosa refresca la lista entera desde la BD en vez de
   * parchear el estado local a mano: con pocas filas y un panel solo-admin,
   * es más simple y no puede desincronizarse — a diferencia del reorder de
   * `pipeline-config.tsx`, acá no hace falta la respuesta optimista de un
   * tablero en vivo.
   */
  async function refresh() {
    const fresh = await fetchLeadOrigins()
    onChanged(fresh)
    router.refresh()
  }

  async function save() {
    if (!form) {
      return
    }
    const label = form.label.trim()
    const key = form.key.trim()
    if (!label) {
      setError({
        message: 'La etiqueta es obligatoria.',
        hint: null,
        archivedId: null,
      })
      return
    }
    if (!form.id && !key) {
      setError({
        message: 'La clave es obligatoria.',
        hint: null,
        archivedId: null,
      })
      return
    }

    setBusy(true)
    setError(null)
    const res = form.id
      ? await updateLeadOrigin(form.id, {
          label,
          color: form.color,
          icon_name: form.icon_name,
          is_active: form.is_active,
        })
      : await createLeadOrigin({
          key,
          label,
          color: form.color,
          icon_name: form.icon_name,
          sort_order: origins.length,
        })
    setBusy(false)
    if (res.error) {
      setError({
        message: res.error,
        hint: null,
        archivedId: res.archivedId ?? null,
      })
      return
    }
    toast.success(form.id ? 'Origen actualizado' : 'Origen creado')
    setForm(null)
    await refresh()
  }

  async function reactivate(archivedId: string) {
    setBusy(true)
    const res = await updateLeadOrigin(archivedId, { is_active: true })
    setBusy(false)
    if (res.error) {
      setError({ message: res.error, hint: null, archivedId: null })
      return
    }
    toast.success('Origen reactivado')
    setForm(null)
    setError(null)
    await refresh()
  }

  async function reorder(origin: LeadOriginRow, dir: 'up' | 'down') {
    const idx = origins.findIndex((o) => o.id === origin.id)
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1
    if (swapIdx < 0 || swapIdx >= origins.length) {
      return
    }
    const other = origins[swapIdx]
    if (!other) {
      return
    }
    setBusy(true)
    const res = await reorderLeadOrigins(
      origin.id,
      origin.sort_order,
      other.id,
      other.sort_order,
    )
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    await refresh()
  }

  async function remove(origin: LeadOriginRow) {
    const ok = await confirm(
      `¿Borrar el origen «${origin.label}»? Esta acción no se puede deshacer.`,
      { title: 'Borrar origen', confirmLabel: 'Borrar', zIndex: Z_INDEX + 1 },
    )
    if (!ok) {
      return
    }
    setBusy(true)
    setError(null)
    const res = await deleteLeadOrigin(origin.id)
    setBusy(false)
    if (res.error) {
      setError({
        message: res.error,
        hint: 'Alternativa: archivalo para que deje de ofrecerse a leads nuevos sin perder el de los que ya lo tienen.',
        archivedId: null,
      })
      return
    }
    toast.success('Origen borrado')
    if (form?.id === origin.id) {
      setForm(null)
    }
    await refresh()
  }

  async function handleFormClose() {
    const ok = await confirm(
      'Hay un origen sin guardar. ¿Descartar los cambios?',
      {
        title: 'Descartar cambios',
        confirmLabel: 'Descartar',
        zIndex: Z_INDEX + 2,
      },
    )
    if (!ok) {
      return
    }
    setForm(null)
    setError(null)
  }

  const errorBlock = error && (
    <p className="text-sm text-(--color-rust)">
      {error.message}
      {error.hint && (
        <span className="mt-1 block text-xs text-(--color-ink-faint)">
          {error.hint}
        </span>
      )}
      {error.archivedId && (
        <button
          type="button"
          onClick={() => reactivate(error.archivedId!)}
          disabled={busy}
          className="btn btn-ghost btn-sm mt-2"
        >
          Reactivar el existente
        </button>
      )}
    </p>
  )

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Gestionar orígenes"
        size="md"
        zIndex={Z_INDEX}
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-(--color-ink-soft)">
              {origins.length === 1 ? '1 origen' : `${origins.length} orígenes`}
            </p>
            <button
              type="button"
              onClick={() => {
                setError(null)
                setForm(emptyForm())
              }}
              className="btn btn-ghost btn-sm gap-1"
            >
              <Plus size={14} /> Nuevo origen
            </button>
          </div>

          {origins.length === 0 ? (
            <p className="py-6 text-center text-sm italic text-(--color-ink-faint)">
              Sin orígenes. Crea el primero para poder elegirlo en un lead.
            </p>
          ) : (
            <ul className="divide-y divide-(--color-line) rounded-lg border border-(--color-line)">
              {origins.map((o, idx) => {
                const Icon = getLeadOriginIcon(o.icon_name)
                return (
                  <li
                    key={o.id}
                    className="flex items-center gap-2 px-3 py-2.5 text-sm"
                  >
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                      style={{ background: `${o.color}15`, color: o.color }}
                    >
                      <Icon size={13} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate font-medium">
                        {o.label}
                        {!o.is_active && (
                          <span className="badge text-(--color-ink-faint)">
                            Archivado
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-(--color-ink-faint)">
                        {o.key}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => reorder(o, 'up')}
                        disabled={busy || idx === 0}
                        className="btn btn-ghost btn-sm p-1 disabled:opacity-30"
                        title="Subir"
                      >
                        <ChevronUp size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => reorder(o, 'down')}
                        disabled={busy || idx === origins.length - 1}
                        className="btn btn-ghost btn-sm p-1 disabled:opacity-30"
                        title="Bajar"
                      >
                        <ChevronDown size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null)
                          setForm(formFromOrigin(o))
                        }}
                        disabled={busy}
                        title="Editar origen"
                        className="btn btn-ghost btn-sm"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(o)}
                        disabled={busy}
                        title="Borrar origen"
                        className="btn btn-ghost btn-sm text-(--color-rust)"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {!form && errorBlock}

          <div className="flex justify-end border-t border-(--color-line) pt-4">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-ghost btn-sm"
            >
              Cerrar
            </button>
          </div>
        </div>

        {dialog}
      </Modal>

      {form && (
        <Modal
          open
          onClose={handleFormClose}
          title={form.id != null ? 'Editar origen' : 'Nuevo origen'}
          size="sm"
          zIndex={Z_INDEX + 1}
        >
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Etiqueta *">
                <input
                  value={form.label}
                  onChange={(e) => changeLabel(e.target.value)}
                  className="input text-sm"
                  autoFocus
                />
              </Field>
              <Field label="Clave interna *">
                <input
                  value={form.key}
                  onChange={(e) => {
                    set('keyTouched', true)
                    set('key', e.target.value)
                  }}
                  disabled={form.id != null}
                  className="input text-sm disabled:opacity-60"
                  placeholder="se_deriva_de_la_etiqueta"
                />
              </Field>
            </div>
            {form.id != null && (
              <p className="text-xs text-(--color-ink-faint)">
                La clave interna no se puede cambiar una vez creado el origen.
              </p>
            )}

            <div>
              <p className="label mb-1.5">Color</p>
              <ColorPicker
                value={form.color}
                onChange={(c) => set('color', c)}
                legibilityCheck={isLegibleOriginColor}
                onRejected={() =>
                  toast.error(
                    'Ese color es casi ilegible sobre fondo claro u oscuro — elegí uno con más contraste.',
                  )
                }
              />
            </div>

            <div>
              <p className="label mb-1.5">Ícono</p>
              <LeadOriginIconPicker
                value={form.icon_name}
                onChange={(name) => set('icon_name', name)}
              />
            </div>

            <Switch
              checked={form.is_active}
              onChange={(v) => set('is_active', v)}
              label="Activo"
              hint="Los orígenes archivados no se ofrecen para leads nuevos, pero los que ya lo tienen lo conservan."
              size="sm"
            />

            <div className="flex gap-2">
              <button
                type="button"
                onClick={save}
                disabled={busy}
                className="btn btn-copper btn-sm"
              >
                {busy && <Loader2 size={14} className="animate-spin" />}
                {form.id ? 'Guardar cambios' : 'Crear origen'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setForm(null)
                  setError(null)
                }}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>

            {errorBlock}
          </div>
        </Modal>
      )}
    </>
  )
}
