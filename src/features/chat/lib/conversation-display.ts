import type { ChatConversationSummary } from '@/types/database'

/**
 * Un directo no tiene `name` propio: se rotula con la otra persona.
 * `counterpart_name` puede ser null si esa fila de membresía no resolvió
 * (por ejemplo, el otro miembro fue borrado) — no debería pasar en la
 * práctica, pero el tipo generado por la vista lo deja abierto.
 */
export function getConversationDisplayName(
  row: Pick<ChatConversationSummary, 'kind' | 'name' | 'counterpart_name'>,
): string {
  if (row.kind === 'direct') {
    return row.counterpart_name ?? 'Usuario eliminado'
  }
  return row.name ?? ''
}
