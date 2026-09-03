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

export interface StatusActionButton {
  target: FollowUpStatus
  label: string
  variant: 'primary' | 'secondary' | 'destructive'
}

/**
 * pending → completar (primario) + cancelar (destructivo). completed/
 * cancelled → solo reabrir (secundario): sin salto directo de cancelado a
 * completado, sin un "cancelar" redundante sobre algo ya cancelado. El
 * prototipo no resuelve este caso — es una decisión propia.
 */
export function resolveStatusActions(
  status: FollowUpStatus,
): StatusActionButton[] {
  if (status === 'pending') {
    return [
      { target: 'completed', label: 'Marcar completado', variant: 'primary' },
      { target: 'cancelled', label: 'Cancelar evento', variant: 'destructive' },
    ]
  }
  return [{ target: 'pending', label: 'Reabrir', variant: 'secondary' }]
}
