import { computeProfileCompleteness } from '@/features/perfil/lib/profile-completeness'
import type { Profile } from '@/types/database'

export function ProfileCompletenessMeter({ profile }: { profile: Profile }) {
  const c = computeProfileCompleteness(profile)

  return (
    <div>
      <div className="flex items-center justify-between gap-2.5">
        <p className="text-[12.5px] font-medium">
          Perfil completo al {c.percent}%
        </p>
        <span className="font-mono text-[11.5px] text-(--color-ink-faint)">
          {c.completedCount}/{c.totalCount}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-(--color-surface-3)">
        <div
          className="h-full rounded-full bg-(--color-copper)"
          style={{ width: `${c.percent}%` }}
        />
      </div>
      {c.missingMessage && (
        <p className="mt-2 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
          {c.missingMessage}
        </p>
      )}
    </div>
  )
}
