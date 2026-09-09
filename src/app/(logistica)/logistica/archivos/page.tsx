import Link from 'next/link'
import { permanentRedirect } from 'next/navigation'
import { CheckCheck, FolderOpen, Truck } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { DocumentTaskGroup } from '@/features/logistica/components/document-tasks'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import {
  getDocumentTasks,
  DOCUMENT_TASK_ROWS_SHOWN,
} from '@/features/logistica/queries/document-tasks'
import { getDailyInboxCounts } from '@/features/logistica/queries/daily-inbox'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * Archivos por tareas → `/logistica/archivos` (fase G9 del rediseño).
 *
 * **Corrección de partida, verificada antes de escribir esta fase.** G0 no
 * llegó a mover el explorador de carpetas: hasta este commit,
 * `archivos/page.tsx` SEGUÍA siendo el explorador completo. Esta fase lo
 * mueve ella misma a `archivos/carpetas/` (sin tocar su lógica) y deja acá la
 * vista por tareas — no es una precondición que ya estuviera cumplida.
 *
 * **El `?por=` viejo redirige** (308, mismo molde que `panel/page.tsx`): hasta
 * este commit la raíz *era* el explorador, así que un bookmark con
 * `?por=vehiculo` o `?por=tipo` apuntando acá tiene que seguir llevando al
 * explorador, ahora en `/logistica/archivos/carpetas`.
 */
export default async function LogisticsFilesTasksPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams

  if (sp.por != null) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(sp)) {
      if (value != null) {
        params.set(key, value)
      }
    }
    const qs = params.toString()
    permanentRedirect(
      qs
        ? `/logistica/archivos/carpetas?${qs}`
        : '/logistica/archivos/carpetas',
    )
  }

  const [permissions, data] = await Promise.all([
    getLogisticsPermissions(),
    getDocumentTasks(),
  ])

  // Sólo cuando no hay nada pendiente: `getDailyInboxCounts()` es `cache()` y
  // la Bandeja ya la pide en su propia página, pero acá es una request
  // aparte, así que sólo se paga cuando hace falta distinguir "no hay ningún
  // vehículo en logística todavía" de "los documentos están genuinamente al
  // día".
  const scope = data.total === 0 ? await getDailyInboxCounts() : null

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Archivos"
        subtitle={
          data.countsFailed
            ? 'No se pudieron contar los documentos pendientes. Los grupos de abajo pueden estar incompletos.'
            : 'Los documentos del ciclo, ordenados por lo que le falta al vehículo — no por carpeta.'
        }
      />

      {data.total === 0 ? (
        scope?.scopeTotal ? (
          <DocumentTasksEmptyState
            nonBlockingResting={data.nonBlockingResting}
          />
        ) : (
          <EmptyState
            icon={<Truck size={32} />}
            title="Sin vehículos en la cadena"
            description="Cuando entre el primer vehículo a una fase de importación, va a aparecer acá."
          />
        )
      ) : (
        <div className="flex flex-col gap-5.5">
          {data.groups.map((group) => (
            <DocumentTaskGroup
              key={group.id}
              group={group}
              rowsShown={DOCUMENT_TASK_ROWS_SHOWN}
              canWriteDocuments={permissions.canWriteDocuments}
            />
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 border-t border-(--color-line) pt-4.5 text-[12.5px] text-(--color-ink-faint)">
        <FolderOpen size={14} className="shrink-0 text-(--color-ink-faint)" />
        <span className="flex-1">
          Si buscás un archivo concreto y no una tarea, están agrupados por
          vehículo y por tipo.
        </span>
        <Link
          href="/logistica/archivos/carpetas"
          className="inline-flex h-8 shrink-0 items-center rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 text-[12.5px] font-semibold text-(--color-ink-soft) transition-colors hover:bg-(--color-paper-soft)"
        >
          Ver carpetas
        </Link>
      </div>
    </section>
  )
}

/**
 * "Una respuesta, no un hueco" — mismo criterio que `InboxEmptyState` (G6): si
 * hay documentos opcionales ausentes (`falta-no-bloqueante`, los 5 no
 * bloqueantes de G3), se dice, en vez de mostrar una pantalla en blanco que no
 * distingue "no hay nada" de "no hay nada URGENTE".
 */
function DocumentTasksEmptyState({
  nonBlockingResting,
}: {
  nonBlockingResting: number
}) {
  return (
    <EmptyState
      icon={<CheckCheck size={32} />}
      title="Todo al día"
      {...(nonBlockingResting > 0
        ? {
            description: `${nonBlockingResting} documento${nonBlockingResting === 1 ? '' : 's'} opcional${nonBlockingResting === 1 ? '' : 'es'} sigue${nonBlockingResting === 1 ? '' : 'n'} sin cargar, sin bloquear nada.`,
          }
        : {})}
    />
  )
}
