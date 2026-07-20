'use client'

import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Phone,
  Plus,
  X,
} from 'lucide-react'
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

type Step = 1 | 2
type StepStatus = 'idle' | 'dirty' | 'ok' | 'error'

const STEPS: { id: Step; label: string }[] = [
  { id: 1, label: 'Contacto' },
  { id: 2, label: 'Detalles' },
]

const TYPE_OPTIONS: { value: LeadType; label: string }[] = [
  { value: 'lead', label: 'Lead' },
  { value: 'prospect', label: 'Prospecto' },
  { value: 'client', label: 'Cliente' },
]

const GENDER_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Sin especificar' },
  { value: 'female', label: 'Femenino' },
  { value: 'male', label: 'Masculino' },
  { value: 'other', label: 'Otro' },
  { value: 'unspecified', label: 'Prefiere no decir' },
]

export function LeadForm({
  action,
  states,
  initial,
  initialPhones,
  initialPrimaryPhone,
  isCreator,
  mode,
  onSuccess,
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
  onSuccess?: () => void
}) {
  const [step, setStep] = useState<Step>(1)
  const [dirty2, setDirty2] = useState(false)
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
  const [origin, setOrigin] = useState(initial?.origin ?? '')
  const [gender, setGender] = useState(initial?.gender ?? '')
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

  function stepStatus(s: Step): StepStatus {
    if (s === 1) {
      if (attemptedSubmit && !step1Valid) {
        return 'error'
      }
      return step1Valid ? 'ok' : 'idle'
    }
    return dirty2 ? 'dirty' : 'idle'
  }

  function goStep(delta: 1 | -1) {
    setStep((s) => Math.min(2, Math.max(1, s + delta)) as Step)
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
    fd.set('origin', origin)
    fd.set('gender', gender)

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
    } else {
      onSuccess?.()
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <StepTabs current={step} onSelect={setStep} status={stepStatus} />

      {/* Paso 1 — Contacto */}
      <section
        className={cn('space-y-3', step !== 1 && 'hidden')}
        aria-hidden={step !== 1}
      >
        <Field label="Nombre completo *">
          <input
            name="full_name"
            className="input"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Ej. Juan Pérez"
            autoFocus={mode === 'edit'}
          />
          {attemptedSubmit && !nameValid && (
            <p className="mt-1 text-sm text-(--color-rust)">
              El nombre es obligatorio.
            </p>
          )}
        </Field>

        {/* Teléfono principal */}
        {mode === 'create' && (
          <div>
            <Field label="Teléfono principal *">
              <div className="flex gap-2">
                <CountryDialCodeSelect
                  value={country.code}
                  onChange={setCountry}
                  className="w-32 shrink-0"
                />
                <input
                  name="primary_phone_local"
                  type="tel"
                  className="input flex-1"
                  placeholder="7xxxxxxx"
                  value={createLocalPhone}
                  onChange={(e) => setCreateLocalPhone(e.target.value)}
                  autoFocus={mode === 'create'}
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
                  className="w-32 shrink-0"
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

        {/* Teléfonos adicionales — secundarios, más discretos */}
        <div className="rounded-lg border border-(--color-line) bg-(--color-paper-soft) p-2.5">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-(--color-ink-faint)">
            <Phone size={11} /> Teléfonos adicionales
          </div>
          {auxPhones.length > 0 && (
            <div className="mb-2 space-y-2">
              {auxPhones.map((p) => (
                <div key={p.key} className="flex flex-wrap gap-2">
                  <CountryDialCodeSelect
                    value={p.country.code}
                    onChange={(c) => updateAuxCountry(p.key, c)}
                    className="w-28 shrink-0 bg-(--color-surface)"
                  />
                  <input
                    type="tel"
                    className="input min-w-32 flex-1 bg-(--color-surface)"
                    value={p.local}
                    onChange={(e) => updateAuxLocal(p.key, e.target.value)}
                    placeholder="7xxxxxxx"
                  />
                  <input
                    type="text"
                    className="input min-w-32 flex-1 bg-(--color-surface)"
                    value={p.label}
                    onChange={(e) => updateAuxLabel(p.key, e.target.value)}
                    placeholder="Ej. Oficina, WhatsApp…"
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

      {/* Paso 2 — Calificación + datos personales */}
      <section
        className={cn('space-y-4', step !== 2 && 'hidden')}
        aria-hidden={step !== 2}
      >
        <div>
          <p className="label mb-1.5">Tipo</p>
          <div className="flex flex-wrap gap-1.5">
            {TYPE_OPTIONS.map((o) => (
              <Pill
                key={o.value}
                selected={type === o.value}
                disabled={isClient}
                onClick={() => {
                  setType(o.value)
                  setDirty2(true)
                }}
                activeStyle={{ background: 'var(--color-copper)' }}
              >
                {o.label}
              </Pill>
            ))}
          </div>
          {type === 'client' && !isClient && (
            <p className="mt-1.5 text-xs text-(--color-ink-soft)">
              Una vez convertido a cliente, no puede revertirse.
            </p>
          )}
          {typeError && (
            <p className="mt-1.5 text-sm text-(--color-rust)">{typeError}</p>
          )}
        </div>

        <div>
          <p className="label mb-1.5">Origen</p>
          <div className="flex flex-wrap gap-1.5">
            <Pill
              selected={origin === ''}
              onClick={() => {
                setOrigin('')
                setDirty2(true)
              }}
              activeStyle={{ background: 'var(--color-ink)' }}
            >
              Sin especificar
            </Pill>
            {LEAD_ORIGIN_OPTIONS.map((o) => (
              <Pill
                key={o.value}
                selected={origin === o.value}
                onClick={() => {
                  setOrigin(o.value)
                  setDirty2(true)
                }}
                activeStyle={{ background: o.color }}
              >
                {o.icon}
                {o.label}
              </Pill>
            ))}
          </div>
        </div>

        {mode === 'create' && states && states.length > 0 && (
          <Field label="Estado inicial">
            <select
              name="current_state_id"
              className="select"
              defaultValue=""
              onChange={() => setDirty2(true)}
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

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Edad">
            <input
              name="age"
              type="number"
              className="input"
              defaultValue={initial?.age ?? ''}
              placeholder="Ej. 35"
              onChange={() => setDirty2(true)}
            />
          </Field>

          <Field label="Ciudad">
            <input
              name="city"
              className="input"
              defaultValue={initial?.city ?? ''}
              placeholder="Santa Cruz, La Paz…"
              onChange={() => setDirty2(true)}
            />
          </Field>

          <Field label="País">
            <input
              name="country"
              className="input"
              defaultValue={initial?.country ?? 'Bolivia'}
              onChange={() => setDirty2(true)}
            />
          </Field>

          <div className="sm:col-span-2">
            <Field label="Dirección">
              <input
                name="address"
                className="input"
                defaultValue={initial?.address ?? ''}
                placeholder="Calle, número, barrio…"
                onChange={() => setDirty2(true)}
              />
            </Field>
          </div>
        </div>

        <div>
          <p className="label mb-1.5">Género</p>
          <div className="flex flex-wrap gap-1.5">
            {GENDER_OPTIONS.map((o) => (
              <Pill
                key={o.value}
                selected={gender === o.value}
                onClick={() => {
                  setGender(o.value)
                  setDirty2(true)
                }}
                activeStyle={{
                  background:
                    o.value === '' ? 'var(--color-ink)' : 'var(--color-copper)',
                }}
              >
                {o.label}
              </Pill>
            ))}
          </div>
        </div>

        <Field label="Notas">
          <textarea
            name="notes"
            rows={3}
            className="textarea w-full"
            defaultValue={initial?.notes ?? ''}
            placeholder="Observaciones, intereses, referencias…"
            onChange={() => setDirty2(true)}
          />
        </Field>
      </section>

      {error && <p className="text-sm text-(--color-rust)">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--color-line) pt-3">
        <div className="flex gap-2">
          {step > 1 && (
            <button
              type="button"
              onClick={() => goStep(-1)}
              className="btn btn-ghost btn-sm"
            >
              <ChevronLeft size={14} /> Anterior
            </button>
          )}
          {step < 2 && (
            <button
              type="button"
              onClick={() => goStep(1)}
              className="btn btn-ghost btn-sm"
            >
              Siguiente <ChevronRight size={14} />
            </button>
          )}
        </div>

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

function Pill({
  selected,
  onClick,
  children,
  activeStyle,
  disabled,
}: {
  selected: boolean
  onClick: () => void
  children: React.ReactNode
  activeStyle: React.CSSProperties
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        selected
          ? 'border-transparent text-white'
          : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) hover:border-(--color-copper)',
      )}
      style={selected ? activeStyle : undefined}
    >
      {children}
    </button>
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
      className="flex gap-2"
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
              'flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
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
