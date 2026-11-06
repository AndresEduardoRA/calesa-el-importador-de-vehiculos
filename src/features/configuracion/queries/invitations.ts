import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { INVITATIONS_PAGE_SIZE } from '@/features/configuracion/lib/invitations'

/** Una invitación pendiente, tal como la muestra Equipo. */
export interface PendingInvitation {
  id: string
  email: string
  roleId: string
  invitedBy: string | null
  createdAt: string
  lastSentAt: string
  sendCount: number
}

export interface PendingInvitationsPage {
  rows: PendingInvitation[]
  /** Todas las pendientes (`count: 'exact'`): la pantalla dice «1–20 de N». */
  total: number
  /** La página que se leyó, ya acotada al rango real. */
  page: number
  pageSize: number
}

/**
 * Las invitaciones pendientes, la más reciente primero, de a `INVITATIONS_PAGE_SIZE`.
 *
 * La tabla acumula historia (aceptadas y revocadas), así que la lista se pagina con `.range()` y pide el total exacto en vez de
 * traer «lo que entre» (`.claude/rules/escala.md` §2). Se apoya en `team_invitations_pending_order`, el índice parcial
 * `(created_at DESC, id DESC) WHERE status = 'pending'`. El gate es la RLS (`rbac.user_role.write`): sin la clave, 0 filas.
 * Un error de la lectura se lanza: tomarlo por «no hay invitaciones» escondería justo lo que hay que reenviar.
 */
export async function getPendingInvitations(
  requestedPage: number,
): Promise<PendingInvitationsPage> {
  const supabase = await createClient()

  async function read(page: number) {
    const from = (page - 1) * INVITATIONS_PAGE_SIZE
    const { data, count, error } = await supabase
      .from('team_invitations')
      .select(
        'id, email, role_id, invited_by, created_at, last_sent_at, send_count',
        {
          count: 'exact',
        },
      )
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + INVITATIONS_PAGE_SIZE - 1)
    if (error) {
      throw new Error(`No se pudieron leer las invitaciones: ${error.message}`)
    }
    return { rows: data ?? [], total: count ?? 0 }
  }

  let page = Math.max(1, Math.floor(requestedPage) || 1)
  let result = await read(page)

  // Se revocó la última de la última página: se vuelve a la última que existe, en vez de mostrar una página vacía.
  if (result.rows.length === 0 && result.total > 0 && page > 1) {
    page = Math.ceil(result.total / INVITATIONS_PAGE_SIZE)
    result = await read(page)
  }

  return {
    rows: result.rows.map((r) => ({
      id: r.id,
      email: r.email,
      roleId: r.role_id,
      invitedBy: r.invited_by,
      createdAt: r.created_at,
      lastSentAt: r.last_sent_at,
      sendCount: r.send_count,
    })),
    total: result.total,
    page,
    pageSize: INVITATIONS_PAGE_SIZE,
  }
}
