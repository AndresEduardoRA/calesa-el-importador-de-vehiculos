export type ActionResult = {
  ok?: boolean
  error?: string
  result?: { leads_transferred: number; importer_id?: string }
}

/**
 * Un rol del catálogo, tal como lo necesita la fila de usuario.
 *
 * `isSystem` decide **cómo** se asigna, no solo cómo se ve:
 *
 * - **de sistema** ⇒ es el rol BASE. Asignarlo reemplaza al anterior (escribe
 *   `profiles.role` y el sincronizador de la Fase 1 borra el rol viejo), no se
 *   acumula, y no se revoca: se reemplaza por otro.
 * - **aditivo** ⇒ se suma como secundario y sobrevive a los cambios de rol
 *   base. Mientras `profiles.role` siga siendo el enum, un rol aditivo **no
 *   puede ser primario** — la base lo enforza con el guardarraíl
 *   `is_primary ⟺ is_system`, y la interfaz no lo ofrece siquiera.
 */
export interface AssignableRole {
  id: string
  key: string
  name: string
  /** Hex, o NULL en los roles de sistema (su insignia usa tokens CSS). */
  color: string | null
  isSystem: boolean
  sortOrder: number
  /** `permisos(rol) ⊆ permisos(yo)` — §4.5, calculada en SQL. */
  isDominated: boolean
}
