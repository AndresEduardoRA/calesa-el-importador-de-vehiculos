'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { Field } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { cn } from '@/lib/utils'
import { categoryColor } from '@/features/contactos/lib/category-colors'
import { CONTACT_COMPANY_COUNTRIES } from '@/features/contactos/lib/country-options'
import {
  RELATION_OPTIONS,
  VISIBILITY_OPTIONS,
} from '@/features/contactos/types'
import type { EmpresaActionResult } from '@/features/contactos/actions/empresa-actions'
import type {
  PersonaActionResult,
  PersonasListResult,
} from '@/features/contactos/actions/persona-actions'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type {
  ContactCategory,
  ContactCompanyRelation,
  ContactCompanyVisibility,
} from '@/types/database'
import { EncargadosField } from './encargados-field'

export type EmpresaFormState =
  { mode: 'create' } | { mode: 'edit'; empresa: EmpresaWithCategories }

const VISIBILITY_HINT = VISIBILITY_OPTIONS.map(
  (o) => `${o.label}: ${o.description}`,
).join(' · ')

/**
 * Mismo par que la ficha (`ficha-header.tsx#VisibilidadChip`): Privada en
 * ámbar, Compartida con `.badge` neutro — un solo dibujo del dato, no dos.
 * La opción no elegida se atenúa (en vez de un tercer estilo "seleccionable
 * gris") para no inventar un tercer look que la ficha no tiene.
 */
function VisibilidadPicker({
  value,
  onChange,
}: {
  value: ContactCompanyVisibility
  onChange: (v: ContactCompanyVisibility) => void
}) {
  const isPrivate = value === 'private'
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        aria-pressed={isPrivate}
        onClick={() => onChange('private')}
        className={cn(
          'inline-flex min-h-11 items-center rounded-full border border-(--color-amber-ink)/40 bg-amber-50 px-3 text-[12.5px] font-medium text-(--color-amber-ink) transition-opacity dark:bg-amber-500/15',
          !isPrivate && 'opacity-45 hover:opacity-100',
        )}
      >
        Privada
      </button>
      <button
        type="button"
        aria-pressed={!isPrivate}
        onClick={() => onChange('shared')}
        className={cn(
          'badge min-h-11 px-3 transition-opacity',
          isPrivate && 'opacity-45 hover:opacity-100',
        )}
      >
        Compartida
      </button>
    </div>
  )
}

function EmpresaForm({
  state,
  categorias,
  onClose,
  onRequestClose,
  onDirtyChange,
  onCreate,
  onUpdate,
  onFetchPersonas,
  onCreatePersona,
  onUpdatePersona,
  onDeletePersona,
}: {
  state: EmpresaFormState
  categorias: ContactCategory[]
  /** Cierre duro, sin preguntar (ya se guardó o no había nada que perder). */
  onClose: () => void
  /** Cierre desde adentro del form (botón Cancelar): pasa por el chequeo de
   *  cambios sin guardar que vive en `EmpresaFormDrawer` (no acá, para que
   *  también lo respeten la `×`, Escape y el fondo del `Drawer`). */
  onRequestClose: () => void
  onDirtyChange: (dirty: boolean) => void
  onCreate: (formData: FormData) => Promise<EmpresaActionResult>
  onUpdate: (id: string, formData: FormData) => Promise<EmpresaActionResult>
  onFetchPersonas: (companyId: string) => Promise<PersonasListResult>
  onCreatePersona: (
    companyId: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onUpdatePersona: (
    id: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onDeletePersona: (id: string) => Promise<PersonaActionResult>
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

  // La empresa recién creada en esta misma visita al drawer: no cerramos al
  // guardar por primera vez, para poder sumarle encargados sin reabrir en
  // modo edición (Encargados solo se habilita con una empresa que ya existe).
  const [created, setCreated] = useState<{ id: string; name: string } | null>(
    null,
  )
  const activeId = empresa?.id ?? created?.id ?? null
  const activeName = empresa?.name ?? created?.name ?? ''

  function markDirty() {
    onDirtyChange(true)
  }

  function toggleCategory(id: string) {
    markDirty()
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
    const res = activeId
      ? await onUpdate(activeId, formData)
      : await onCreate(formData)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    onDirtyChange(false)
    router.refresh()
    if (!activeId && res.empresaId) {
      setCreated({
        id: res.empresaId,
        name: String(formData.get('name') ?? ''),
      })
      return
    }
    onClose()
  }

  return (
    <form action={handleSubmit} className="space-y-5">
      <div className="space-y-4">
        <p className="kicker">Identidad</p>

        <Field label="Nombre de la empresa *">
          <input
            name="name"
            required
            defaultValue={empresa?.name}
            onChange={markDirty}
            className="input"
          />
        </Field>

        <Field label="Categorías">
          <div className="flex flex-wrap gap-1.5">
            {categorias.map((cat) => {
              const active = categoryIds.has(cat.id)
              const color = categoryColor(cat.name)
              return (
                <label
                  key={cat.id}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[12.5px] font-medium"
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
                    onChange={() => {
                      markDirty()
                      setRelation(opt.value)
                    }}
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
                    <span className="block text-sm font-medium">
                      {opt.label}
                    </span>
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

        <Field label="Quién la ve" hint={VISIBILITY_HINT}>
          <VisibilidadPicker
            value={visibility}
            onChange={(v) => {
              markDirty()
              setVisibility(v)
            }}
          />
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
      </div>

      <div className="space-y-4 border-t border-(--color-line) pt-5">
        <p className="kicker">Contacto</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ciudad">
            <input
              name="city"
              defaultValue={empresa?.city ?? ''}
              onChange={markDirty}
              className="input"
            />
          </Field>
          <Field label="País">
            <select
              name="country"
              defaultValue={empresa?.country ?? 'Bolivia'}
              onChange={markDirty}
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
            onChange={markDirty}
            className="input"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Teléfono">
            <input
              name="phone"
              defaultValue={empresa?.phone ?? ''}
              onChange={markDirty}
              className="input"
            />
          </Field>
          <Field label="Email">
            <input
              name="email"
              type="email"
              defaultValue={empresa?.email ?? ''}
              onChange={markDirty}
              className="input"
            />
          </Field>
        </div>
        {/* Sin zona propia en las tres pactadas (identidad / contacto /
            encargados): queda acá, junto al resto de lo que no es ni
            identidad ni gente — ver reporte de cierre. */}
        <Field label="Notas">
          <textarea
            name="notes"
            rows={3}
            defaultValue={empresa?.notes ?? ''}
            onChange={markDirty}
            className="textarea"
          />
        </Field>
      </div>

      <div className="space-y-3 border-t border-(--color-line) pt-5">
        <p className="kicker">Encargados</p>
        <EncargadosField
          companyId={activeId}
          companyName={activeName}
          onFetchPersonas={onFetchPersonas}
          onCreatePersona={onCreatePersona}
          onUpdatePersona={onUpdatePersona}
          onDeletePersona={onDeletePersona}
        />
      </div>

      {error && <p className="text-sm text-(--color-rust)">{error}</p>}

      <div className="flex gap-2 border-t border-(--color-line) pt-4">
        <button
          type="submit"
          disabled={busy}
          className="btn btn-copper h-11 flex-1 justify-center"
        >
          {busy && <Loader2 size={14} className="animate-spin" />}
          {activeId ? 'Guardar cambios' : 'Crear empresa'}
        </button>
        <button
          type="button"
          onClick={onRequestClose}
          disabled={busy}
          className="btn btn-ghost h-11"
        >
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
  onFetchPersonas,
  onCreatePersona,
  onUpdatePersona,
  onDeletePersona,
}: {
  state: EmpresaFormState | null
  categorias: ContactCategory[]
  onClose: () => void
  onCreate: (formData: FormData) => Promise<EmpresaActionResult>
  onUpdate: (id: string, formData: FormData) => Promise<EmpresaActionResult>
  onFetchPersonas: (companyId: string) => Promise<PersonasListResult>
  onCreatePersona: (
    companyId: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onUpdatePersona: (
    id: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onDeletePersona: (id: string) => Promise<PersonaActionResult>
}) {
  const { confirm, dialog: confirmDialog } = useConfirm()
  const [dirty, setDirty] = useState(false)

  // Vive acá y no en `EmpresaForm` porque el `Drawer` (con su `×`/Escape/fondo)
  // no remonta entre empresas — `EmpresaForm` sí, vía el `key` de abajo — así
  // que sin este ajuste un "sin guardar" de la visita anterior seguiría
  // preguntando en la siguiente. Ajuste durante el render, no en un efecto
  // (mismo criterio que `event-quick-drawer.tsx`): evita el re-render en
  // cascada que un `setState` síncrono dentro de `useEffect` provocaría.
  const targetKey = state
    ? state.mode === 'edit'
      ? state.empresa.id
      : 'create'
    : null
  const [trackedTargetKey, setTrackedTargetKey] = useState(targetKey)
  if (targetKey !== trackedTargetKey) {
    setTrackedTargetKey(targetKey)
    setDirty(false)
  }

  async function handleClose() {
    if (!dirty) {
      onClose()
      return
    }
    const ok = await confirm(
      'Hay cambios sin guardar en esta empresa. Se van a perder si cerrás ahora.',
      { title: 'Cerrar sin guardar', confirmLabel: 'Cerrar sin guardar' },
    )
    if (ok) {
      onClose()
    }
  }

  const title = state?.mode === 'edit' ? 'Editar empresa' : 'Nueva empresa'

  return (
    <>
      <Drawer
        open={state != null}
        onClose={handleClose}
        title={title}
        size="md"
      >
        {state && (
          <EmpresaForm
            key={targetKey ?? 'create'}
            state={state}
            categorias={categorias}
            onClose={onClose}
            onRequestClose={handleClose}
            onDirtyChange={setDirty}
            onCreate={onCreate}
            onUpdate={onUpdate}
            onFetchPersonas={onFetchPersonas}
            onCreatePersona={onCreatePersona}
            onUpdatePersona={onUpdatePersona}
            onDeletePersona={onDeletePersona}
          />
        )}
      </Drawer>
      {confirmDialog}
    </>
  )
}
