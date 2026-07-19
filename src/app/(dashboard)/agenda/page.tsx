import { CalendarClock } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { PaginationBar } from '@/components/ui/pagination'
import { NewEventForm } from '@/features/agenda/components/agenda-parts'
import { createEvent } from '@/features/agenda/actions'
import { EventCard } from '@/features/agenda/components/event-card'
import { getAgendaData } from '@/features/agenda/queries/agenda-list'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 20

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)
  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1

  await requireProfile()

  const { advisors, upcoming, past, pastTotal } = await getAgendaData(from, to)

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Calendario"
        title="Agenda"
        subtitle="Reuniones, visitas y compromisos del equipo."
      />

      <NewEventForm action={createEvent} advisors={advisors} />

      <section className="space-y-3">
        <h2 className="kicker">Próximos</h2>
        {upcoming.length > 0 ? (
          <div className="grid gap-3">
            {upcoming.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<CalendarClock size={32} />}
            title="Nada agendado"
            description="Crea un evento para organizarte con tu equipo."
          />
        )}
      </section>

      {(past.length > 0 || page > 1) && (
        <section className="space-y-3">
          <h2 className="kicker">Pasados / cerrados</h2>
          {past.length > 0 && (
            <div className="grid gap-3">
              {past.map((e) => (
                <EventCard key={e.id} event={e} dim />
              ))}
            </div>
          )}
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            total={pastTotal}
            searchParams={sp}
            basePath="/agenda"
          />
        </section>
      )}
    </div>
  )
}
