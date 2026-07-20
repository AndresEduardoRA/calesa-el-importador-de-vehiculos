import {
  parseDialCode,
  type CountryItem,
} from '@/components/ui/country-dial-code-select'
import type { LeadType } from '@/types/database'

// Forma serializable del borrador del formulario de CREAR lead (exclusivo del
// modo crear). Puro, sin I/O: define el shape + el valor vacío. La persistencia
// vive en `stores/lead-draft-store.ts`.

export interface LeadDraftAuxPhone {
  local: string
  label: string
  country: CountryItem
}

export interface LeadDraft {
  fullName: string
  createLocalPhone: string
  country: CountryItem
  type: LeadType
  origin: string
  gender: string
  currentStateId: string
  age: string
  city: string
  countryText: string
  address: string
  notes: string
  auxPhones: LeadDraftAuxPhone[]
  step: 1 | 2
}

export const DEFAULT_LEAD_COUNTRY = 'Bolivia'

export const EMPTY_LEAD_DRAFT: LeadDraft = {
  fullName: '',
  createLocalPhone: '',
  country: parseDialCode('').country,
  type: 'lead',
  origin: '',
  gender: '',
  currentStateId: '',
  age: '',
  city: '',
  countryText: DEFAULT_LEAD_COUNTRY,
  address: '',
  notes: '',
  auxPhones: [],
  step: 1,
}

/** ¿El borrador está vacío (equivale a un formulario recién abierto)? Se usa
 *  para decidir si mostrar "descartar borrador". Ignora el país del prefijo y el
 *  paso, que por sí solos no representan contenido escrito por el usuario. */
export function isLeadDraftEmpty(draft: LeadDraft): boolean {
  return (
    draft.fullName.trim() === '' &&
    draft.createLocalPhone.trim() === '' &&
    draft.type === 'lead' &&
    draft.origin === '' &&
    draft.gender === '' &&
    draft.currentStateId === '' &&
    draft.age === '' &&
    draft.city === '' &&
    draft.countryText === DEFAULT_LEAD_COUNTRY &&
    draft.address === '' &&
    draft.notes === '' &&
    draft.auxPhones.length === 0
  )
}
