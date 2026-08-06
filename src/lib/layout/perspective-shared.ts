// Constantes y tipos de perspectiva SIN dependencias de servidor.
// Client-safe: puede importarse desde Client Components y desde el servidor.
// La lógica server-only (cookies + BD) vive en @/lib/layout/perspective.

export const PERSPECTIVE_COOKIE = 'perspective'

/** Un rol que el usuario puede adoptar como perspectiva. */
export interface PerspectiveOption {
  /** `roles.key`. */
  key: string
  /** `roles.name`. */
  name: string
}

/**
 * Etiquetas cortas para el switcher, por `roles.key`.
 *
 * **Lookup con fallback, no `Record<UserRole, …>` exhaustivo**: un mapa
 * exhaustivo rompe la compilación en cuanto `UserRole` deje de ser una unión
 * de 3 literales (Fase 9), y no tiene nada que decir de un rol aditivo. Un rol
 * que no esté acá usa el `roles.name` que trae la BD.
 *
 * Existe —en vez de usar `roles.name` siempre— para no cambiar lo que el
 * usuario ve: el rol `admin` se llama "Admin" en la BD y "Administrador" en
 * `roleLabel`, y el switcher siempre mostró la forma corta.
 */
const PERSPECTIVE_SHORT_LABEL: Record<string, string> = {
  advisor: 'Asesor',
  admin: 'Admin',
  owner: 'Dueño',
}

/** Etiqueta corta de una perspectiva, con caída al nombre que trae la BD. */
export function perspectiveLabel(option: PerspectiveOption): string {
  return PERSPECTIVE_SHORT_LABEL[option.key] ?? option.name
}

export interface Perspective {
  /** `roles.key` del rol efectivo con el que se renderiza la UI. */
  role: string
  /** Rol real (base) del usuario autenticado. */
  realRole: string
  /**
   * **Hay una simulación activa**: el usuario eligió una perspectiva distinta
   * de su rol base. `false` es el "Sin simular" de §8.2 ④ del diseño.
   *
   * Existe porque `role === realRole` **no** significa lo mismo que "sin
   * simular" en cuanto alguien tiene roles aditivos: simular el rol base
   * intersecta contra los permisos de ESE rol y borra los aditivos. Ver
   * `getEffectivePermissions()`, que es quien consume esta bandera.
   */
  simulating: boolean
  /** Perspectivas que el usuario puede seleccionar, de menor a mayor alcance. */
  allowed: PerspectiveOption[]
}
