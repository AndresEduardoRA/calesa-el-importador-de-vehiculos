import { RoleBadge } from '@/components/ui/ui'
import { initials } from '@/lib/utils'
import type { RoleContextEntry } from '@/features/auth/lib/roles'
import type { Profile } from '@/types/database'
import { HandleChip } from './handle-chip'
import { ProfileCompletenessMeter } from './profile-completeness-meter'

/**
 * Cabecera de `/perfil`. El avatar es de solo lectura acá — la edición (con
 * el botón de cámara del prototipo) sigue viviendo exclusivamente en
 * `ProfilePersonalForm`, más abajo; duplicar un segundo editor arriba
 * requeriría sacar ese estado del formulario, que es más que un restyle.
 */
export function ProfileHeader({
  profile,
  roles,
  siteUrl,
}: {
  profile: Profile
  roles: RoleContextEntry[]
  siteUrl: string
}) {
  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-(--color-line) bg-(--color-card-bg) p-5.5 shadow-theme-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex h-19 w-19 flex-none items-center justify-center overflow-hidden rounded-full bg-(--color-surface-2) text-xl font-semibold text-(--color-ink-soft) ring-2 ring-(--color-line)">
          {profile.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.avatar_url}
              alt={profile.full_name}
              className="h-full w-full object-cover"
            />
          ) : (
            initials(profile.full_name)
          )}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-[22px] font-bold tracking-tight">
              {profile.full_name}
            </h1>
            {roles.map((r) => (
              <RoleBadge key={r.key} role={r} />
            ))}
          </div>
          {profile.bio && (
            <p className="mt-1.5 max-w-md text-[13px] text-(--color-ink-soft)">
              {profile.bio}
            </p>
          )}
          {profile.handle && (
            <HandleChip handle={profile.handle} siteUrl={siteUrl} />
          )}
        </div>
      </div>

      <div className="w-full flex-none border-t border-(--color-line) pt-4 sm:w-64 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5.5">
        <ProfileCompletenessMeter profile={profile} />
      </div>
    </div>
  )
}
