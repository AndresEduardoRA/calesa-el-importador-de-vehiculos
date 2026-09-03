import type { Profile } from '@/types/database'

const FIELDS: { key: keyof Profile; label: string }[] = [
  { key: 'avatar_url', label: 'foto de perfil' },
  { key: 'phone', label: 'teléfono' },
  { key: 'address', label: 'dirección' },
  { key: 'bio', label: 'bio' },
  { key: 'handle', label: 'usuario' },
  { key: 'website', label: 'sitio web' },
  { key: 'social_fb', label: 'Facebook' },
  { key: 'social_ig', label: 'Instagram' },
  { key: 'social_wa', label: 'WhatsApp' },
  { key: 'social_x', label: 'X' },
  { key: 'social_tiktok', label: 'TikTok' },
  { key: 'social_yt', label: 'YouTube' },
]

const MAX_LISTED_MISSING = 3

export interface ProfileCompleteness {
  percent: number
  completedCount: number
  totalCount: number
  missingLabels: string[]
  /** Frase lista para mostrar ("Falta sitio web, Instagram y Facebook"), o null si está completo. */
  missingMessage: string | null
}

/**
 * "Perfil completo al N%": cuenta los 12 campos opcionales reales de
 * `profiles` (no arbitrario — son todas las columnas de contacto/redes que
 * el usuario puede llenar; `full_name`/`email` quedan afuera por ser
 * `NOT NULL`, y `role`/`is_blocked`/etc. no son datos de perfil editables).
 */
export function computeProfileCompleteness(
  profile: Profile,
): ProfileCompleteness {
  const missing = FIELDS.filter((f) => !hasValue(profile[f.key]))
  const completedCount = FIELDS.length - missing.length
  const missingLabels = missing.map((f) => f.label)

  return {
    percent: Math.round((completedCount / FIELDS.length) * 100),
    completedCount,
    totalCount: FIELDS.length,
    missingLabels,
    missingMessage: formatMissingMessage(missingLabels),
  }
}

function hasValue(v: unknown): boolean {
  return typeof v === 'string' && v.trim() !== ''
}

function formatMissingMessage(missing: string[]): string | null {
  if (missing.length === 0) {
    return null
  }
  if (missing.length <= MAX_LISTED_MISSING) {
    return `Falta ${joinWithY(missing)}.`
  }
  const shown = missing.slice(0, 2)
  const rest = missing.length - shown.length
  return `Falta ${shown.join(', ')} y ${rest} más.`
}

function joinWithY(items: string[]): string {
  if (items.length === 1) {
    return items[0]!
  }
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}
