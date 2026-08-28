import type { PermissionKey, Profile } from '@/types/database'
import type { PerspectiveOption } from '@/lib/layout/perspective-shared'

/**
 * El rol que se muestra en la insignia / el pie del sidebar. Con multi-rol no
 * es necesariamente `profile.role`: es el rol aditivo de mayor `sort_order`, y
 * cae al rol base si no hay ninguno (ver `getDisplayRole()`).
 */
export interface RoleDisplay {
  /** `roles.key`. */
  key: string
  /** `roles.name`. */
  name: string
  /** `roles.color` — NULL en los roles de sistema, que usan tokens CSS. */
  color: string | null
}

/** Props base que reciben tanto `Sidebar` como `TopbarApp` desde el layout padre. */
export interface LayoutShellProps {
  profile: Profile
  /** `roles.key` de la perspectiva activa. */
  perspective: string
  /** Roles que el usuario puede simular, de menor a mayor alcance. */
  allowed: PerspectiveOption[]
  /** Hay una simulación activa (`Perspective.simulating`) — ver `getPerspective()`. */
  simulating: boolean
  displayRole: RoleDisplay
  /**
   * Permisos efectivos, ya resueltos en el servidor por
   * `getEffectivePermissions()`. El nav los usa para los items restringidos
   * por clave; el chrome no vuelve a decidir nada por su cuenta ni compara
   * `role`.
   */
  permissions: PermissionKey[]
  live: boolean
}
