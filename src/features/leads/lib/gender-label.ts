import { GENDER_OPTIONS } from '@/features/leads/components/lead-form/types'

/** Etiqueta legible de `lead.gender`, derivada de las opciones del formulario. */
export const GENDER_LABEL: Record<string, string> = Object.fromEntries(
  GENDER_OPTIONS.filter((o) => o.value).map((o) => [o.value, o.label]),
)
