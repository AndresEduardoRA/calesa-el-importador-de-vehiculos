import type { EventRow, FollowUpStatus, Profile } from '@/types/database'

/**
 * Espeja exactamente las policies RLS "events: editar"/"events: eliminar"
 * (creador, o admin/owner) — no es un límite de seguridad nuevo, RLS lo
 * sigue siendo. Sirve solo para deshabilitar con motivo visible en la UI en
 * vez de dejar que la mutación falle en silencio.
 */
export function canManageEvent(
  viewer: Pick<Profile, 'id' | 'role'>,
  event: Pick<EventRow, 'created_by'>,
): boolean {
  return (
    viewer.id === event.created_by ||
    viewer.role === 'admin' ||
    viewer.role === 'owner'
  )
}

export interface StatusAction {
  target: FollowUpStatus
  label: string
}

export interface StatusActions {
  /** La única acción de estado que se muestra como botón primario a ancho
   * completo en el footer. */
  primary: StatusAction
  /** Acciones de estado que van dentro del menú del kebab. Vacío cuando no
   * hay ninguna acción de estado secundaria para ese status. */
  menu: StatusAction[]
}

/**
 * pending → completar (primaria) + cancelar (en el menú). completed/
 * cancelled → solo reabrir (primaria), sin acciones de estado en el menú:
 * sin salto directo de cancelado a completado, sin un "cancelar" redundante
 * sobre algo ya cancelado. El prototipo no resuelve este caso — es una
 * decisión propia.
 */
export function resolveStatusActions(status: FollowUpStatus): StatusActions {
  if (status === 'pending') {
    return {
      primary: { target: 'completed', label: 'Marcar completado' },
      menu: [{ target: 'cancelled', label: 'Cancelar evento' }],
    }
  }
  return {
    primary: { target: 'pending', label: 'Reabrir evento' },
    menu: [],
  }
}
