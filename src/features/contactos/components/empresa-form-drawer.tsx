'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { Field } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import { categoryColor } from '@/features/contactos/lib/category-colors'
import { CONTACT_COMPANY_COUNTRIES } from '@/features/contactos/lib/country-options'
import {
  RELATION_OPTIONS,
  VISIBILITY_OPTIONS,
} from '@/features/contactos/types'
import type { EmpresaActionResult } from '@/features/contactos/actions/empresa-actions'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type {
  ContactCategory,
  ContactCompanyRelation,
  ContactCompanyVisibility,
} from '@/types/database'

export type EmpresaFormState =
  { mode: 'create' } | { mode: 'edit'; empresa: EmpresaWithCategories }

function EmpresaForm({
  state,
  categorias,
  onClose,
  onCreate,
  onUpdate,
}: {
  state: EmpresaFormState
  categorias: ContactCategory[]
  onClose: () => void
  onCreate: (formData: FormData) => Promise<EmpresaActionResult>
  onUpdate: (id: string, formData: FormData) => Promise<EmpresaActionResult>
}) {
  const router = useRouter()
  const empresa = state.mode === 'edit' ? state.empresa : null

  const [relation, setRelation] = useState<ContactCompanyRelation | ''>(
    (empresa?.relation as ContactCompanyRelation | null) ?? '',
  )
  const [visibility, setVisibility] = useState<ContactCompanyVisibility>(
    (empresa?.visibility as ContactCompanyVisibility | undefined) ?? 'private',
  )
  const [categoryIds, setCategoryIds] = useState<Set<string>>(
    new Set(empresa?.categoryIds ?? []),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function toggleCategory(id: string) {
    setCategoryIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  async function handleSubmit(formData: FormData) {
    setBusy(true)
    setError(null)
    const res =
      state.mode === 'edit'
        ? await onUpdate(state.empresa.id, formData)
        : await onCreate(formData)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    onClose()
    router.refresh()
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      <Field label="Nombre de la empresa *">
        <input
          name="name"
          required
          defaultValue={empresa?.name}
          className="input"
        />
      </Field>

      <Field label="Relación">
        <div className="space-y-1.5">
          {RELATION_OPTIONS.map((opt) => {
            const active = relation === opt.value
            return (
              <label
                key={opt.value}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3',
                  active
                    ? 'border-(--color-copper) bg-(--color-copper-soft)'
                    : 'border-(--color-line) bg-(--color-surface-2)',
                )}
              >
                <input
                  type="radio"
                  name="relation-option"
                  value={opt.value}
                  checked={active}
                  onChange={() => setRelation(opt.value)}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2',
                    active
                      ? 'border-(--color-copper)'
                      : 'border-(--color-line-strong)',
                  )}
                >
                  {active && (
                    <span className="h-1.5 w-1.5 rounded-full bg-(--color-copper)" />
                  )}
                </span>
                <span>
                  <span className="block text-sm font-medium">{opt.label}</span>
                  <span className="block text-xs text-(--color-ink-faint)">
                    {opt.description}
                  </span>
                </span>
              </label>
            )
          })}
        </div>
      </Field>
      {/* Puente a FormData: un radio con `checked` no se re-sincroniza con el
          estado tras el `form.reset()` nativo que React dispara al fallar la
          action — mismo puente de texto controlado que usa `event-form-fields.tsx`. */}
      <input
        type="text"
        name="relation"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        value={relation}
        onChange={() => {}}
      />

      <Field label="Categorías">
        <div className="flex flex-wrap gap-1.5">
          {categorias.map((cat) => {
            const active = categoryIds.has(cat.id)
            const color = categoryColor(cat.name)
            return (
              <label
                key={cat.id}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[12.5px] font-medium"
                style={
                  active
                    ? { borderColor: color, background: `${color}20`, color }
                    : {
                        borderColor: 'var(--color-line)',
                        color: 'var(--color-ink-soft)',
                      }
                }
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggleCategory(cat.id)}
                  className="sr-only"
                />
                {active && <Check size={12} />}
                {cat.name}
              </label>
            )
          })}
        </div>
      </Field>
      {[...categoryIds].map((id) => (
        <input
          key={id}
          type="text"
          name="category_ids"
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          value={id}
          onChange={() => {}}
        />
      ))}

      <p className="kicker">Ubicación y contacto</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ciudad">
          <input
            name="city"
            defaultValue={empresa?.city ?? ''}
            className="input"
          />
        </Field>
        <Field label="País">
          <select
            name="country"
            defaultValue={empresa?.country ?? 'Bolivia'}
            className="select"
          >
            {CONTACT_COMPANY_COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Dirección">
        <input
          name="address"
          defaultValue={empresa?.address ?? ''}
          className="input"
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Teléfono">
          <input
            name="phone"
            defaultValue={empresa?.phone ?? ''}
            className="input"
          />
        </Field>
        <Field label="Email">
          <input
            name="email"
            type="email"
            defaultValue={empresa?.email ?? ''}
            className="input"
          />
        </Field>
      </div>

      <Field label="Quién lo ve">
        <div className="space-y-1.5">
          {VISIBILITY_OPTIONS.map((opt) => {
            const active = visibility === opt.value
            return (
              <label
                key={opt.value}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3',
                  active
                    ? 'border-(--color-copper) bg-(--color-copper-soft)'
                    : 'border-(--color-line) bg-(--color-surface-2)',
                )}
              >
                <input
                  type="radio"
                  name="visibility-option"
                  value={opt.value}
                  checked={active}
                  onChange={() => setVisibility(opt.value)}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2',
                    active
                      ? 'border-(--color-copper)'
                      : 'border-(--color-line-strong)',
                  )}
                >
                  {active && (
                    <span className="h-1.5 w-1.5 rounded-full bg-(--color-copper)" />
                  )}
                </span>
                <span>
                  <span className="block text-sm font-medium">{opt.label}</span>
                  <span className="block text-xs text-(--color-ink-faint)">
                    {opt.description}
                  </span>
                </span>
              </label>
            )
          })}
        </div>
      </Field>
      <input
        type="text"
        name="visibility"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        value={visibility}
        onChange={() => {}}
      />

      <Field label="Notas">
        <textarea
          name="notes"
          rows={3}
          defaultValue={empresa?.notes ?? ''}
          className="textarea"
        />
      </Field>

      {error && <p className="text-sm text-(--color-rust)">{error}</p>}

      <div className="flex gap-2 border-t border-(--color-line) pt-4">
        <button
          type="submit"
          disabled={busy}
          className="btn btn-copper flex-1 justify-center"
        >
          {busy && <Loader2 size={14} className="animate-spin" />}
          {state.mode === 'edit' ? 'Guardar cambios' : 'Crear empresa'}
        </button>
        <button type="button" onClick={onClose} className="btn btn-ghost">
          Cancelar
        </button>
      </div>
    </form>
  )
}

export function EmpresaFormDrawer({
  state,
  categorias,
  onClose,
  onCreate,
  onUpdate,
}: {
  state: EmpresaFormState | null
  categorias: ContactCategory[]
  onClose: () => void
  onCreate: (formData: FormData) => Promise<EmpresaActionResult>
  onUpdate: (id: string, formData: FormData) => Promise<EmpresaActionResult>
}) {
  const title = state?.mode === 'edit' ? 'Editar empresa' : 'Nueva empresa'
  return (
    <Drawer open={state != null} onClose={onClose} title={title} size="md">
      {state && (
        <EmpresaForm
          key={state.mode === 'edit' ? state.empresa.id : 'create'}
          state={state}
          categorias={categorias}
          onClose={onClose}
          onCreate={onCreate}
          onUpdate={onUpdate}
        />
      )}
    </Drawer>
  )
}
