import type { Profile, UserRole } from '@/types/database'

/** Props base que reciben tanto `Sidebar` como `TopbarApp` desde el layout padre. */
export interface LayoutShellProps {
  profile: Profile
  perspective: UserRole
  allowed: UserRole[]
  live: boolean
}
