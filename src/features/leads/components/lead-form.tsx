'use client'

import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, Loader2, Plus, X } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import type { LeadPhone, LeadType } from '@/types/database'
import {
  checkLeadPhone,
  type CheckLeadPhoneResult,
  type DuplicateLeadInfo,
} from '@/features/leads/actions'
import {
  CountryDialCodeSelect,
  parseDialCode,
  type CountryItem,
} from '../../../components/ui/country-dial-code-select'
import { LEAD_ORIGIN_OPTIONS } from '@/features/leads/lib/lead-origin'

interface AuxPhone {
  id?: string
  local: string
  label: string
  key: string
  country: CountryItem
}

interface LeadInitial {
  full_name?: string
  primary_phone?: string | null
  type?: LeadType
  address?: string | null
  age?: number | null
  notes?: string | null
  city?: string | null
  country?: string | null
  gender?: string | null
  origin?: string | null
}

type Step = 1 | 2 | 3
type StepStatus = 'idle' | 'dirty' | 'ok' | 'error'

const STEPS: { id: Step; label: string }[] = [
  { id: 1, label: 'Contacto' },
  { id: 2, label: 'Calificación' },
  { id: 3, label: 'Datos personales' },
]

export function LeadForm({
  action,
  states,
  initial,
  initialPhones,
  initialPrimaryPhone,
  isCreator,
  mode,
}: {
  action: (
    fd: FormData,
  ) => Promise<
    | { error: string }
    | { duplicate: DuplicateLeadInfo }
    | { ok: boolean }
    | void
  >
  states?: {
    id: string
    name: string
    color: string
    is_initial: boolean
    allowed_roles: string[]
  }[]
  initial?: LeadInitial
  initialPhones?: Pick<LeadPhone, 'id' | 'phone' | 'label'>[]
  initialPrimaryPhone?: string | null
  isCreator?: boolean
  mode: 'create' | 'edit'
}) {
  const [step, setStep] = useState<Step>(1)
  const [dirtySteps, setDirtySteps] = useState<Set<Step>>(new Set())
  const [attemptedSubmit, setAttemptedSubmit] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [fullName, setFullName] = useState(initial?.full_name ?? '')
  const [createLocalPhone, setCreateLocalPhone] = useState('')
  const [phoneCheck, setPhoneCheck] = useState<CheckLeadPhoneResult | null>(
    null,
  )
  const [checkingPhone, setCheckingPhone] = useState(false)
  const phoneCheckTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [duplicateCreator, setDuplicateCreator] = useState<
    DuplicateLeadInfo['creator'] | null
  >(null)
  const [typeError, setTypeError] = useState<string | null>(null)
  const [type, setType] = useState<LeadType>(initial?.type ?? 'lead')
  const [country, setCountry] = useState<CountryItem>(
    () => parseDialCode('').country,
  )
  const [editCountry, setEditCountry] = useState<CountryItem>(
    () => parseDialCode(initialPrimaryPhone ?? '').country,
  )
  const [editLocalPhone, setEditLocalPhone] = useState<string>(
    () => parseDialCode(initialPrimaryPhone ?? '').local,
  )
  const [auxPhones, setAuxPhones] = useState<AuxPhone[]>(
    (initialPhones ?? []).map((p, i) => {
      const parsed = parseDialCode(p.phone)
      return {
        id: p.id,
        local: parsed.local,
        label: p.label ?? '',
        key: p.id ?? `initial-${i}`,
        country: parsed.country,
      }
    }),
  )

  const isClient = initial?.type === 'client'

  const nameValid = fullName.trim() !== ''
  const phoneValid = mode === 'edit' || createLocalPhone.trim() !== ''
  const step1Valid = nameValid && phoneValid

  function markDirty(s: Step) {
    setDirtySteps((prev) => (prev.has(s) ? prev : new Set(prev).add(s)))
  }

  function stepStatus(s: Step): StepStatus {
    if (s === 1) {
      if (attemptedSubmit && !step1Valid) {
        return 'error'
      }
      return step1Valid ? 'ok' : 'idle'
    }
    return dirtySteps.has(s) ? 'dirty' : 'idle'
  }

  function addPhone() {
    setAuxPhones((prev) => [
      ...prev,
      {
        local: '',
        label: '',
        key: Math.random().toString(36).slice(2),
        country: parseDialCode('').country,
      },
    ])
  }

  function removePhone(key: string) {
    setAuxPhones((prev) => prev.filter((p) => p.key !== key))
  }

  function updateAuxLocal(key: string, local: string) {
    setAuxPhones((prev) =>
      prev.map((p) => (p.key === key ? { ...p, local } : p)),
    )
  }

  function updateAuxLabel(key: string, label: string) {
    setAuxPhones((prev) =>
      prev.map((p) => (p.key === key ? { ...p, label } : p)),
    )
  }

  function updateAuxCountry(key: string, c: CountryItem) {
    setAuxPhones((prev) =>
      prev.map((p) => (p.key === key ? { ...p, country: c } : p)),
    )
  }

  // Reinicia el chequeo de duplicado apenas cambia el teléfono/país/modo,
  // ajustando el estado durante el render en vez de en el efecto.
  const [prevPhoneCheckKey, setPrevPhoneCheckKey] = useState({
    createLocalPhone,
    country,
    mode,
  })
  if (
    createLocalPhone !== prevPhoneCheckKey.createLocalPhone ||
    country !== prevPhoneCheckKey.country ||
    mode !== prevPhoneCheckKey.mode
  ) {
    setPrevPhoneCheckKey({ createLocalPhone, country, mode })
    if (mode === 'create') {
      setPhoneCheck(null)
      setCheckingPhone(createLocalPhone.trim() !== '')
    }
  }

  useEffect(() => {
    if (mode !== 'create') {
      return
    }
    if (phoneCheckTimer.current) {
      clearTimeout(phoneCheckTimer.current)
    }
    const trimmed = createLocalPhone.trim()
    if (!trimmed) {
      return
    }
    phoneCheckTimer.current = setTimeout(async () => {
      const result = await checkLeadPhone(country.dialCode + trimmed)
      setCheckingPhone(false)
      if ('error' in result) {
        return
      }
      setPhoneCheck(result)
    }, 500)
    return () => {
      if (phoneCheckTimer.current) {
        clearTimeout(phoneCheckTimer.current)
      }
    }
  }, [createLocalPhone, country, mode])

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    setAttemptedSubmit(true)
    setError(null)
    setPhoneError(null)
    setDuplicateCreator(null)
    setTypeError(null)

    if (!step1Valid) {
      setStep(1)
      return
    }

    if (mode === 'edit' && isClient && type === 'prospect') {
      setTypeError('No puede revertir un cliente a prospecto.')
      setStep(2)
      return
    }

    const fd = new FormData(e.currentTarget)
    fd.set('type', type)

    if (mode === 'create') {
      const localPhone = (
        (fd.get('primary_phone_local') as string) ?? ''
      ).trim()
      fd.set('primary_phone', country.dialCode + localPhone)
      fd.delete('primary_phone_local')
    } else if (isCreator) {
      fd.set('primary_phone', editCountry.dialCode + editLocalPhone.trim())
    }

    fd.set(
      'phones_json',
      JSON.stringify(
        auxPhones
          .filter((p) => p.local.trim())
          .map((p) => ({
            id: p.id,
            phone: p.country.dialCode + p.local.trim(),
            label: p.label.trim() || null,
          })),
      ),
    )

    setSaving(true)
    const res = await action(fd)
    setSaving(false)

    if (res && 'duplicate' in res) {
      setPhoneError(res.duplicate.message)
      setDuplicateCreator(res.duplicate.creator)
      setStep(1)
    } else if (res && 'error' in res && res.error) {
      setError(res.error)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <StepTabs current={step} onSelect={setStep} status={stepStatus} />

      {/* Paso 1 — Contacto */}
      <section
        className={cn('space-y-4', step !== 1 && 'hidden')}
        aria-hidden={step !== 1}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre completo *">
            <input
              name="full_name"
              className="input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ej. Juan Pérez"
            />
            {attemptedSubmit && !nameValid && (
              <p className="mt-1 text-sm text-(--color-rust)">
                El nombre es obligatorio.
              </p>
            )}
          </Field>

          {mode === 'create' && (
            <div>
              <Field label="Teléfono principal *">
                <div className="flex gap-2">
                  <CountryDialCodeSelect
                    value={country.code}
                    onChange={setCountry}
                    className="w-40 shrink-0"
                  />
                  <input
                    name="primary_phone_local"
                    type="tel"
                    className="input flex-1"
                    placeholder="7xxxxxxx"
                    value={createLocalPhone}
                    onChange={(e) => setCreateLocalPhone(e.target.value)}
                  />
                </div>
              </Field>
              {attemptedSubmit && !phoneValid && (
                <p className="mt-1.5 text-sm text-(--color-rust)">
                  El teléfono es obligatorio.
                </p>
              )}
              {checkingPhone && (
                <p className="mt-1.5 flex items-center gap-1 text-xs text-(--color-ink-soft)">
                  <Loader2 size={12} className="animate-spin" /> Verificando…
                </p>
              )}
              {!checkingPhone &&
                phoneCheck?.available === false &&
                phoneCheck.reason === 'duplicate' && (
                  <div className="mt-1.5 space-y-1">
                    <p className="text-sm text-(--color-rust)">
                      Este número ya pertenece a{' '}
                      <strong>{phoneCheck.existing_lead?.full_name}</strong> (
                      {phoneCheck.existing_lead?.type === 'client'
                        ? 'Cliente'
                        : 'Prospecto'}
                      ), registrado por {phoneCheck.creator?.full_name}.
                    </p>
                    {phoneCheck.is_mine && phoneCheck.existing_lead && (
                      <a
                        href={`/leads/${phoneCheck.existing_lead.id}`}
                        className="btn btn-ghost btn-sm"
                      >
                        Abrir lead
                      </a>
                    )}
                  </div>
                )}
              {phoneError && (
                <div className="mt-1.5 space-y-1">
                  <p className="text-sm text-(--color-rust)">{phoneError}</p>
                  {duplicateCreator && (
                    <p className="text-xs text-(--color-ink-soft)">
                      Asesor: {duplicateCreator.full_name}
                      {duplicateCreator.phone
                        ? ` · ${duplicateCreator.phone}`
                        : ''}
                      {duplicateCreator.email
                        ? ` · ${duplicateCreator.email}`
                        : ''}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {mode === 'edit' && isCreator && (
            <div>
              <Field label="Teléfono principal">
                <div className="flex gap-2">
                  <CountryDialCodeSelect
                    value={editCountry.code}
                    onChange={setEditCountry}
                    className="w-40 shrink-0"
                  />
                  <input
                    type="tel"
                    className="input flex-1"
                    value={editLocalPhone}
                    onChange={(e) => setEditLocalPhone(e.target.value)}
                    placeholder="71234567"
                  />
                </div>
              </Field>
              {phoneError && (
                <div className="mt-1.5 space-y-1">
                  <p className="text-sm text-(--color-rust)">{phoneError}</p>
                  {duplicateCreator && (
                    <p className="text-xs text-(--color-ink-soft)">
                      Asesor: {duplicateCreator.full_name}
                      {duplicateCreator.phone
                        ? ` · ${duplicateCreator.phone}`
                        : ''}
                      {duplicateCreator.email
                        ? ` · ${duplicateCreator.email}`
                        : ''}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Teléfonos adicionales */}
        <div>
          <p className="label mb-2">Teléfonos adicionales</p>
          {auxPhones.length > 0 && (
            <div className="mb-2 space-y-3">
              {auxPhones.map((p) => (
                <div key={p.key} className="space-y-1.5">
                  <div className="flex gap-2">
                    <CountryDialCodeSelect
                      value={p.country.code}
                      onChange={(c) => updateAuxCountry(p.key, c)}
                      className="w-40 shrink-0"
                    />
                    <input
                      type="tel"
                      className="input flex-1"
                      value={p.local}
                      onChange={(e) => updateAuxLocal(p.key, e.target.value)}
                      placeholder="7xxxxxxx"
                    />
                    <button
                      type="button"
                      onClick={() => removePhone(p.key)}
                      className="btn btn-ghost btn-sm shrink-0"
                      aria-label="Eliminar teléfono"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <input
                    type="text"
                    className="input"
                    value={p.label}
                    onChange={(e) => updateAuxLabel(p.key, e.target.value)}
                    placeholder="Etiqueta (opcional)"
                  />
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={addPhone}
            className="btn btn-ghost btn-sm"
          >
            <Plus size={14} /> Agregar teléfono
          </button>
        </div>
      </section>

      {/* Paso 2 — Calificación */}
      <section
        className={cn('space-y-4', step !== 2 && 'hidden')}
        aria-hidden={step !== 2}
        onChange={() => markDirty(2)}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Field label="Tipo">
              <select
                name="type"
                className="select"
                value={type}
                onChange={(e) => setType(e.target.value as LeadType)}
                disabled={isClient}
              >
                <option value="lead">Lead</option>
                <option value="prospect">Prospecto</option>
                <option value="client">Cliente</option>
              </select>
            </Field>
            {type === 'client' && !isClient && (
              <p className="mt-1 text-xs text-(--color-ink-soft)">
                Una vez convertido a cliente, no puede revertirse.
              </p>
            )}
            {typeError && (
              <p className="mt-1 text-sm text-(--color-rust)">{typeError}</p>
            )}
          </div>

          <Field label="Origen">
            <select
              name="origin"
              className="select"
              defaultValue={initial?.origin ?? ''}
            >
              <option value="">— Sin especificar —</option>
              {LEAD_ORIGIN_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>

          {mode === 'create' && states && states.length > 0 && (
            <Field label="Estado inicial">
              <select
                name="current_state_id"
                className="select"
                defaultValue=""
              >
                <option value="">— Ninguno —</option>
                {states
                  .filter((st) => st.is_initial)
                  .map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
              </select>
            </Field>
          )}
        </div>
      </section>

      {/* Paso 3 — Datos personales + nota */}
      <section
        className={cn('space-y-6', step !== 3 && 'hidden')}
        aria-hidden={step !== 3}
        onChange={() => markDirty(3)}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Edad">
            <input
              name="age"
              type="number"
              className="input"
              defaultValue={initial?.age ?? ''}
              placeholder="Ej. 35"
            />
          </Field>

          <Field label="Género">
            <select
              name="gender"
              className="select"
              defaultValue={initial?.gender ?? ''}
            >
              <option value="">— Sin especificar —</option>
              <option value="female">Femenino</option>
              <option value="male">Masculino</option>
              <option value="other">Otro</option>
              <option value="unspecified">Prefiere no decir</option>
            </select>
          </Field>

          <Field label="Ciudad">
            <input
              name="city"
              className="input"
              defaultValue={initial?.city ?? ''}
              placeholder="Santa Cruz, La Paz…"
            />
          </Field>

          <Field label="País">
            <input
              name="country"
              className="input"
              defaultValue={initial?.country ?? 'Bolivia'}
            />
          </Field>

          <div className="sm:col-span-2">
            <Field label="Dirección">
              <input
                name="address"
                className="input"
                defaultValue={initial?.address ?? ''}
                placeholder="Calle, número, barrio…"
              />
            </Field>
          </div>
        </div>

        <Field label="Notas">
          <textarea
            name="notes"
            rows={4}
            className="textarea w-full"
            defaultValue={initial?.notes ?? ''}
            placeholder="Observaciones, intereses, referencias…"
          />
        </Field>
      </section>

      {error && <p className="text-sm text-(--color-rust)">{error}</p>}

      <div className="flex gap-2 border-t border-(--color-line) pt-4">
        <button
          type="submit"
          disabled={
            saving || (mode === 'create' && phoneCheck?.available === false)
          }
          className="btn btn-copper"
        >
          {saving && <Loader2 size={15} className="animate-spin" />}
          {mode === 'create' ? 'Crear lead' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  )
}

function StepTabs({
  current,
  onSelect,
  status,
}: {
  current: Step
  onSelect: (s: Step) => void
  status: (s: Step) => StepStatus
}) {
  return (
    <div
      role="tablist"
      aria-label="Pasos del formulario"
      className="flex gap-2 overflow-x-auto pb-1"
    >
      {STEPS.map((s) => {
        const isCurrent = s.id === current
        const st = status(s.id)
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={isCurrent}
            onClick={() => onSelect(s.id)}
            className={cn(
              'flex shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
              isCurrent
                ? 'border-(--color-copper) bg-(--color-copper-soft) text-(--color-copper-dark)'
                : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) hover:border-(--color-copper)',
            )}
          >
            <StepBadge index={s.id} status={st} current={isCurrent} />
            {s.label}
          </button>
        )
      })}
    </div>
  )
}

function StepBadge({
  index,
  status,
  current,
}: {
  index: number
  status: StepStatus
  current: boolean
}) {
  if (status === 'error') {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-(--color-rust) text-white">
        <AlertCircle size={12} />
      </span>
    )
  }
  if (status === 'ok' || status === 'dirty') {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-(--color-pine) text-white">
        <Check size={12} />
      </span>
    )
  }
  return (
    <span
      className={cn(
        'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs',
        current
          ? 'border-(--color-copper) text-(--color-copper)'
          : 'border-(--color-line-strong) text-(--color-ink-faint)',
      )}
    >
      {index}
    </span>
  )
}
