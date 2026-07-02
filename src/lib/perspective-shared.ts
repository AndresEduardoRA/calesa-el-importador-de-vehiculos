// Constantes y tipos de perspectiva SIN dependencias de servidor.
// Client-safe: puede importarse desde Client Components y desde el servidor.
// La lógica server-only (cookies) vive en @/lib/perspective.
import type { UserRole } from "@/types/database";

export const PERSPECTIVE_COOKIE = "perspective";

/**
 * Perspectivas que cada rol real puede adoptar (orden bajo→alto).
 * Una perspectiva es siempre ≤ el rol real: admin/owner pueden "ver como"
 * un rol inferior sin cambiar su rol.
 */
export const ALLOWED: Record<UserRole, UserRole[]> = {
  advisor: ["advisor"],
  admin: ["advisor", "admin"],
  owner: ["advisor", "admin", "owner"],
};

/** Etiquetas cortas para las tabs del switcher (distinto de roleLabel de utils). */
export const PERSPECTIVE_LABEL: Record<UserRole, string> = {
  advisor: "Asesor",
  admin: "Admin",
  owner: "Dueño",
};

export interface Perspective {
  /** Rol efectivo con el que se renderiza la UI. */
  role: UserRole;
  /** Rol real del usuario autenticado. */
  realRole: UserRole;
  /** Perspectivas que el usuario puede seleccionar. */
  allowed: UserRole[];
}
