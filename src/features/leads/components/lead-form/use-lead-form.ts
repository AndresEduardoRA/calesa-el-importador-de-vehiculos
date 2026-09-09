'use client'

import { useEffect, useRef, useState } from 'react'
import {
  checkLeadPhone,
  claimLeadByPhone,
  type CheckLeadPhoneResult,
  type DuplicateLeadInfo,
} from '@/features/leads/actions'
import {
  parseDialCode,
  type CountryItem,
} from '@/components/ui/country-dial-code-select'
import type { LeadType } from '@/types/database'
import { useLeadDraftStore } from '@/features/leads/stores/lead-draft-store'
import type { LeadDraft } from '@/features/leads/lib/lead-draft'
import type { AuxPhone, LeadFormProps } from './types'

export function useLeadForm({
  action,
  initial,
  initialPhones,
  initialPrimaryPhone,
  isCreator,
  mode,
  onSuccess,
  onClaimSuccess,
}: LeadFormProps) {
  // El borrador es EXCLUSIVO de crear: en editar `initDraft` queda en null y ni
  // se lee ni se escribe el store. Se captura una sola vez al montar (lazy init).
  const [initDraft] = useState<LeadDraft | null>(() =>
    mode === 'create' ? useLeadDraftStore.getState().draft : null,
  )

  const [attemptedSubmit, setAttemptedSubmit] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [fullName, setFullName] = useState(
    initDraft?.fullName ?? initial?.full_name ?? '',
  )
  const [createLocalPhone, setCreateLocalPhone] = useState(
    initDraft?.createLocalPhone ?? '',
  )
  const [phoneCheck, setPhoneCheck] = useState<CheckLeadPhoneResult | null>(
    null,
  )
  const [checkingPhone, setCheckingPhone] = useState(false)
  const phoneCheckTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [duplicateCreator, setDuplicateCreator] = useState<
    DuplicateLeadInfo['creator'] | null
  >(null)
  const [claiming, setClaiming] = useState(false)
  const [claimError, setClaimError] = useState<string | null>(null)
  const [typeError, setTypeError] = useState<string | null>(null)
  const [type, setType] = useState<LeadType>(
    initDraft?.type ?? initial?.type ?? 'lead',
  )
  const [origin, setOrigin] = useState(
    initDraft?.origin ?? initial?.origin ?? '',
  )
  const [gender, setGender] = useState(
    initDraft?.gender ?? initial?.gender ?? '',
  )
  const [country, setCountry] = useState<CountryItem>(
    () => initDraft?.country ?? parseDialCode('').country,
  )
  const [editCountry, setEditCountry] = useState<CountryItem>(
    () => parseDialCode(initialPrimaryPhone ?? '').country,
  )
  const [editLocalPhone, setEditLocalPhone] = useState<string>(
    () => parseDialCode(initialPrimaryPhone ?? '').local,
  )
  const [auxPhones, setAuxPhones] = useState<AuxPhone[]>(() => {
    if (initDraft) {
      return initDraft.auxPhones.map((p, i) => ({
        local: p.local,
        label: p.label,
        key: `draft-${i}`,
        country: p.country,
      }))
    }
    return (initialPhones ?? []).map((p, i) => {
      const parsed = parseDialCode(p.phone)
      return {
        id: p.id,
        local: parsed.local,
        label: p.label ?? '',
        key: p.id ?? `initial-${i}`,
        country: parsed.country,
      }
    })
  })

  // Campos secundarios — controlados para tener un único objeto de estado.
  const [currentStateId, setCurrentStateId] = useState(
    initDraft?.currentStateId ?? '',
  )
  const [age, setAge] = useState(
    initDraft?.age ?? (initial?.age != null ? String(initial.age) : ''),
  )
  const [city, setCity] = useState(initDraft?.city ?? initial?.city ?? '')
  const [countryText, setCountryText] = useState(
    initDraft?.countryText ?? initial?.country ?? 'Bolivia',
  )
  const [address, setAddress] = useState(
    initDraft?.address ?? initial?.address ?? '',
  )
  const [notes, setNotes] = useState(initDraft?.notes ?? initial?.notes ?? '')

  const isClient = initial?.type === 'client'

  const nameValid = fullName.trim() !== ''
  const phoneValid = mode === 'edit' || createLocalPhone.trim() !== ''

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
      setClaimError(null)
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

  // Write-through del borrador (solo crear): persiste el estado del formulario en
  // sessionStorage en cada cambio, para restaurarlo al reabrir. Editar no escribe.
  useEffect(() => {
    if (mode !== 'create') {
      return
    }
    useLeadDraftStore.getState().save({
      fullName,
      createLocalPhone,
      country,
      type,
      origin,
      gender,
      currentStateId,
      age,
      city,
      countryText,
      address,
      notes,
      auxPhones: auxPhones.map((p) => ({
        local: p.local,
        label: p.label,
        country: p.country,
      })),
    })
  }, [
    mode,
    fullName,
    createLocalPhone,
    country,
    type,
    origin,
    gender,
    currentStateId,
    age,
    city,
    countryText,
    address,
    notes,
    auxPhones,
  ])

  function discardDraft() {
    useLeadDraftStore.getState().clear()
    setFullName('')
    setCreateLocalPhone('')
    setCountry(parseDialCode('').country)
    setType('lead')
    setOrigin('')
    setGender('')
    setCurrentStateId('')
    setAge('')
    setCity('')
    setCountryText('Bolivia')
    setAddress('')
    setNotes('')
    setAuxPhones([])
    setAttemptedSubmit(false)
    setError(null)
    setPhoneError(null)
    setDuplicateCreator(null)
    setTypeError(null)
    setPhoneCheck(null)
    setClaimError(null)
  }

  const canDiscard =
    mode === 'create' &&
    (fullName.trim() !== '' ||
      createLocalPhone.trim() !== '' ||
      type !== 'lead' ||
      origin !== '' ||
      gender !== '' ||
      currentStateId !== '' ||
      age !== '' ||
      city !== '' ||
      countryText !== 'Bolivia' ||
      address !== '' ||
      notes !== '' ||
      auxPhones.length > 0)

  function focusField(form: HTMLFormElement, selector: string) {
    const el = form.querySelector<HTMLElement>(selector)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el?.focus()
  }

  /**
   * Reclama por teléfono el lead dormido que `phoneCheck.reclaimable` marcó.
   * El teléfono se captura ACÁ, antes del `await` — si el usuario lo cambia
   * mientras el reclamo está en vuelo, ese cambio no afecta a este reclamo (y
   * el campo queda deshabilitado mientras tanto, ver `contact-fields.tsx`).
   *
   * `claimLeadByPhone` no devuelve un id a propósito (`claim_lead_by_phone()`
   * no lo recibe del cliente): reclamado el lead, el llamante ya lo alcanza,
   * así que volver a llamar `checkLeadPhone` con el mismo número cae en la
   * rama `is_mine` y trae `existing_lead.id` — sin inventar nada acá.
   */
  async function claimLead() {
    if (mode !== 'create') {
      return
    }
    const phone = country.dialCode + createLocalPhone.trim()
    setClaiming(true)
    setClaimError(null)
    const claimRes = await claimLeadByPhone(phone)
    if ('error' in claimRes) {
      setClaiming(false)
      setClaimError(claimRes.error)
      return
    }
    const recheck = await checkLeadPhone(phone)
    setClaiming(false)
    if ('error' in recheck) {
      setClaimError(recheck.error)
      return
    }
    setPhoneCheck(recheck)
    if (recheck.existing_lead?.id) {
      onClaimSuccess?.(recheck.existing_lead.id)
    }
  }

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    setAttemptedSubmit(true)
    setError(null)
    setPhoneError(null)
    setDuplicateCreator(null)
    setTypeError(null)
    setClaimError(null)

    if (!nameValid || !phoneValid) {
      focusField(
        form,
        !nameValid ? '[name="full_name"]' : '[name="primary_phone_local"]',
      )
      return
    }

    if (mode === 'edit' && isClient && type === 'prospect') {
      setTypeError('No puede revertir un cliente a prospecto.')
      form
        .querySelector<HTMLElement>('[data-field="type"]')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }

    const fd = new FormData(form)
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
      focusField(form, '[name="primary_phone_local"]')
      // Los dos caminos del duplicado terminan igual: `create_lead()` (acá) y
      // `check_lead_phone()` (el debounce mientras se escribe) comparten la
      // misma regla de alcance, pero sólo el segundo trae `reclaimable`. En
      // vez de mostrar el mensaje genérico del RPC de creación, se vuelve a
      // consultar `checkLeadPhone` con el mismo número para que este camino
      // pinte el mismo CTA de reclamo que el debounce ya mostraría. El
      // mensaje del RPC de creación queda sólo como respaldo si esa segunda
      // consulta falla.
      if (mode === 'create') {
        const recheck = await checkLeadPhone(
          (fd.get('primary_phone') as string) ?? '',
        )
        if ('error' in recheck) {
          setPhoneError(res.duplicate.message)
          setDuplicateCreator(res.duplicate.creator)
        } else {
          setPhoneCheck(recheck)
        }
      } else {
        setPhoneError(res.duplicate.message)
        setDuplicateCreator(res.duplicate.creator)
      }
    } else if (res && 'error' in res && res.error) {
      setError(res.error)
    } else {
      // Éxito: en crear se limpia el borrador (el modo editar no lo toca).
      if (mode === 'create') {
        useLeadDraftStore.getState().clear()
      }
      onSuccess?.(res && 'id' in res ? res.id : undefined)
    }
  }

  return {
    mode,
    isCreator,
    isClient,
    // validación / envío
    attemptedSubmit,
    nameValid,
    phoneValid,
    saving,
    error,
    handleSubmit,
    // borrador (solo crear)
    canDiscard,
    discardDraft,
    // contacto
    fullName,
    setFullName,
    createLocalPhone,
    setCreateLocalPhone,
    country,
    setCountry,
    editCountry,
    setEditCountry,
    editLocalPhone,
    setEditLocalPhone,
    checkingPhone,
    phoneCheck,
    phoneError,
    duplicateCreator,
    claiming,
    claimError,
    claimLead,
    // teléfonos auxiliares
    auxPhones,
    addPhone,
    removePhone,
    updateAuxLocal,
    updateAuxLabel,
    updateAuxCountry,
    // detalles
    type,
    setType,
    typeError,
    origin,
    setOrigin,
    gender,
    setGender,
    currentStateId,
    setCurrentState: setCurrentStateId,
    age,
    setAge,
    city,
    setCity,
    countryText,
    setCountryText,
    address,
    setAddress,
    notes,
    setNotes,
  }
}

export type UseLeadFormReturn = ReturnType<typeof useLeadForm>
