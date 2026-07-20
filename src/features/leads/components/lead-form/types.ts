import type { LeadPhone, LeadType } from '@/types/database'
import type { CountryItem } from '@/components/ui/country-dial-code-select'
import type { DuplicateLeadInfo } from '@/features/leads/actions'

export type Step = 1 | 2
export type StepStatus = 'idle' | 'dirty' | 'ok' | 'error'

export interface AuxPhone {
  id?: string
  local: string
  label: string
  key: string
  country: CountryItem
}

export interface LeadInitial {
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

export interface LeadInitialState {
  id: string
  name: string
  color: string
  is_initial: boolean
  allowed_roles: string[]
}

export interface LeadFormProps {
  action: (
    fd: FormData,
  ) => Promise<
    | { error: string }
    | { duplicate: DuplicateLeadInfo }
    | { ok: boolean; id?: string }
    | void
  >
  states?: LeadInitialState[]
  initial?: LeadInitial
  initialPhones?: Pick<LeadPhone, 'id' | 'phone' | 'label'>[]
  initialPrimaryPhone?: string | null
  isCreator?: boolean
  mode: 'create' | 'edit'
  onSuccess?: (id?: string) => void
}

export const STEPS: { id: Step; label: string }[] = [
  { id: 1, label: 'Contacto' },
  { id: 2, label: 'Detalles' },
]

export const TYPE_OPTIONS: { value: LeadType; label: string }[] = [
  { value: 'lead', label: 'Lead' },
  { value: 'prospect', label: 'Prospecto' },
  { value: 'client', label: 'Cliente' },
]

export const GENDER_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Sin especificar' },
  { value: 'female', label: 'Femenino' },
  { value: 'male', label: 'Masculino' },
  { value: 'other', label: 'Otro' },
  { value: 'unspecified', label: 'Prefiere no decir' },
]
