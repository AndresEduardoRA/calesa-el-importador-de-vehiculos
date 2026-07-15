import { LEAD_ORIGIN_MAP } from '@/features/leads/lib/lead-origin'

export function LeadOriginBadge({
  origin,
  compact = false,
}: {
  origin: string | null | undefined
  compact?: boolean
}) {
  if (!origin) {
    return null
  }

  const opt = LEAD_ORIGIN_MAP[origin as keyof typeof LEAD_ORIGIN_MAP]
  if (!opt) {
    return null
  }

  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium"
      style={{
        borderColor: opt.color,
        color: opt.color,
        background: `${opt.color}15`,
      }}
      title={opt.label}
    >
      {opt.icon}
      {!compact && opt.label}
    </span>
  )
}
