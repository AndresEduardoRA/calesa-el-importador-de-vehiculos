'use client'

import { useEffect, useRef, useState } from 'react'
import {
  checkLeadPhone,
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
import type { AuxPhone, LeadFormProps, Step, StepStatus } from './types'

export function useLeadForm({
  action,
  initial,
  initialPhones,
  initialPrimaryPhone,
  isCreator,
  mode,
  onSuccess,
}: LeadFormProps) {
  // El borrador es EXCLUSIVO de crear: en editar `initDraft` queda en null y ni
  // se lee ni se escribe el store. Se captura una sola vez al montar (lazy init).
  const [initDraft] = useState<LeadDraft | null>(() =>
    mode === 'create' ? useLeadDraftStore.getState().draft : null,
  )

  const [step, setStep] = useState<Step>(initDraft?.step ?? 1)
  const [dirty2, setDirty2] = useState(false)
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
  const [typeError, setTypeError] = useState<string | null>(null)
  const [type, setTypeState] = useState<LeadType>(
    initDraft?.type ?? initial?.type ?? 'lead',
  )
  const [origin, setOriginState] = useState(
    initDraft?.origin ?? initial?.origin ?? '',
  )
  const [gender, setGenderState] = useState(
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

  // Campos del Paso 2 — controlados (antes no controlados) para tener un único
  // objeto de estado del formulario.
  const [currentStateId, setCurrentStateId] = useState(
    initDraft?.currentStateId ?? '',
  )
  const [age, setAgeState] = useState(
    initDraft?.age ?? (initial?.age != null ? String(initial.age) : ''),
  )
  const [city, setCityState] = useState(initDraft?.city ?? initial?.city ?? '')
  const [countryText, setCountryTextState] = useState(
    initDraft?.countryText ?? initial?.country ?? 'Bolivia',
  )
  const [address, setAddressState] = useState(
    initDraft?.address ?? initial?.address ?? '',
  )
  const [notes, setNotesState] = useState(
    initDraft?.notes ?? initial?.notes ?? '',
  )

  const isClient = initial?.type === 'client'

  const nameValid = fullName.trim() !== ''
  const phoneValid = mode === 'edit' || createLocalPhone.trim() !== ''
  const step1Valid = nameValid && phoneValid

  // Marca el Paso 2 como tocado cuando cambia cualquiera de sus campos.
  function setType(v: LeadType) {
    setTypeState(v)
    setDirty2(true)
  }
  function setOrigin(v: string) {
    setOriginState(v)
    setDirty2(true)
  }
  function setGender(v: string) {
    setGenderState(v)
    setDirty2(true)
  }
  function setAge(v: string) {
    setAgeState(v)
    setDirty2(true)
  }
  function setCity(v: string) {
    setCityState(v)
    setDirty2(true)
  }
  function setCountryText(v: string) {
    setCountryTextState(v)
    setDirty2(true)
  }
  function setAddress(v: string) {
    setAddressState(v)
    setDirty2(true)
  }
  function setNotes(v: string) {
    setNotesState(v)
    setDirty2(true)
  }
  function setCurrentState(v: string) {
    setCurrentStateId(v)
    setDirty2(true)
  }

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
      step,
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
    step,
  ])

  function discardDraft() {
    useLeadDraftStore.getState().clear()
    setFullName('')
    setCreateLocalPhone('')
    setCountry(parseDialCode('').country)
    setTypeState('lead')
    setOriginState('')
    setGenderState('')
    setCurrentStateId('')
    setAgeState('')
    setCityState('')
    setCountryTextState('Bolivia')
    setAddressState('')
    setNotesState('')
    setAuxPhones([])
    setStep(1)
    setDirty2(false)
    setAttemptedSubmit(false)
    setError(null)
    setPhoneError(null)
    setDuplicateCreator(null)
    setTypeError(null)
    setPhoneCheck(null)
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
    // pasos
    step,
    setStep,
    goStep,
    stepStatus,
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
    setCurrentState,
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
