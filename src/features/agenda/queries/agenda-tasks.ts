import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { Profile, Task } from '@/types/database'

/** Una tarea con `due_at` garantizado — invariante que establece el filtro
 *  `.not('due_at', 'is', null)` de abajo. Evita `!`/opcionales sueltos en
 *  toda la UI que la consume (no hay dónde ubicar en un calendario una tarea
 *  sin fecha). */
export type AgendaTask = Task & { due_at: string }

export interface AgendaTasksData {
  tasks: AgendaTask[]
  /** Perfiles de responsable+creador realmente presentes en `tasks` —
   *  acotado, nunca un fetch abierto. */
  people: Pick<Profile, 'id' | 'full_name'>[]
  /** task_id → conversation_id, solo para tareas que alguna vez tuvieron una
   *  ficha de chat (`chat_messages.task_id`) — permite el enlace "Volver a
   *  la conversación" en el drawer. Ausente = tarea suelta, sin origen de
   *  chat, o ficha ya no accesible (ver comentario en la query). */
  conversationIdByTask: Record<string, string>
}

/**
 * Tareas en `[dueAtStartISO, dueAtEndExclusiveISO)` que el usuario puede ver
 * en SU agenda: responsable o creador. `"tasks: leer"` tiene una tercera
 * rama (`can_access_task`, miembro de la conversación que trae la ficha) más
 * amplia que eso — confiar el filtrado solo a RLS mostraría acá una tarea
 * ajena, visible solo por chat, violando "veo las mías y las que creé, nada
 * más". Mismo tipo de fuga que ya obligó a la vista `events_agenda` para
 * eventos, pero acá no hace falta una vista nueva: las dos ramas válidas son
 * columnas simples, así que un `.or()` en TypeScript alcanza (a diferencia
 * de eventos, que necesitaban joins/roles). `viewerId` lo pasa el caller
 * (ya tiene `requireProfile()` en `page.tsx`) — no se vuelve a pedir acá,
 * mismo patrón que `getAdvisorReminders` (`dashboard/queries/
 * advisor-reminders.ts`), que ya arma un `.or()` así de acotado.
 *
 * `.not('due_at', 'is', null)` excluye tareas nacidas en el chat sin fecha:
 * no tienen dónde ir en un calendario que posiciona por `due_at`.
 */
export async function getAgendaTasksData(
  dueAtStartISO: string,
  dueAtEndExclusiveISO: string,
  viewerId: string,
): Promise<AgendaTasksData> {
  const supabase = await createClient()

  const { data: tasksData } = await supabase
    .from('tasks')
    .select('*')
    .is('deleted_at', null)
    .not('due_at', 'is', null)
    .gte('due_at', dueAtStartISO)
    .lt('due_at', dueAtEndExclusiveISO)
    .or(`assignee_id.eq.${viewerId},created_by.eq.${viewerId}`)
    .order('due_at', { ascending: true })
    .returns<AgendaTask[]>()

  const tasks = tasksData ?? []
  const peopleIds = Array.from(
    new Set(tasks.flatMap((t) => [t.assignee_id, t.created_by])),
  )
  const taskIds = tasks.map((t) => t.id)

  const [peopleResult, messagesResult] = await Promise.all([
    peopleIds.length > 0
      ? supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', peopleIds)
          .returns<Pick<Profile, 'id' | 'full_name'>[]>()
      : Promise.resolve({ data: [] as Pick<Profile, 'id' | 'full_name'>[] }),
    // Sin filtrar deleted_at: "chat_messages: leer" ya lo exige en su propia
    // RLS, así que agregarlo acá sería un no-op — no es una réplica de
    // is_standalone_task() (esa función es SECURITY DEFINER, corre sin RLS;
    // esta query sí la tiene). Si la ficha ya no es accesible, esta query
    // simplemente no trae esa fila — degradación segura, el enlace de
    // "volver a la conversación" no aparece, no se rompe.
    taskIds.length > 0
      ? supabase
          .from('chat_messages')
          .select('task_id, conversation_id')
          .in('task_id', taskIds)
          .returns<{ task_id: string | null; conversation_id: string }[]>()
      : Promise.resolve({
          data: [] as { task_id: string | null; conversation_id: string }[],
        }),
  ])

  const conversationIdByTask: Record<string, string> = {}
  for (const row of messagesResult.data ?? []) {
    if (row.task_id) {
      conversationIdByTask[row.task_id] = row.conversation_id
    }
  }

  return {
    tasks,
    people: peopleResult.data ?? [],
    conversationIdByTask,
  }
}
