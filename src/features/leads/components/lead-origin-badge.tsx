import {
  DEFAULT_LEAD_ORIGIN_ICON_NAME,
  LEAD_ORIGIN_ICONS,
} from '@/features/leads/lib/lead-origin-icons'

/**
 * `label`/`color`/`iconName` vienen denormalizados en `leads_safe`
 * (`origin_label`/`origin_color`/`origin_icon_name`, join contra
 * `lead_origins`) — nunca hace falta una consulta aparte para pintar esto.
 */
export function LeadOriginBadge({
  origin,
  label,
  color,
  iconName,
  compact = false,
}: {
  origin: string | null | undefined
  label: string | null | undefined
  color: string | null | undefined
  iconName: string | null | undefined
  compact?: boolean
}) {
  if (!origin || !label || !color) {
    return null
  }

  const Icon =
    (iconName && LEAD_ORIGIN_ICONS[iconName]) ||
    LEAD_ORIGIN_ICONS[DEFAULT_LEAD_ORIGIN_ICON_NAME]!

  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium"
      style={{
        borderColor: color,
        color,
        background: `${color}15`,
      }}
      title={label}
    >
      <Icon size={12} />
      {!compact && label}
    </span>
  )
}
