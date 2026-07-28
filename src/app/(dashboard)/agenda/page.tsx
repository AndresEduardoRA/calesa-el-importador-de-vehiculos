import { CalendarClock } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { PaginationBar } from '@/components/ui/pagination'
import { NewEventForm } from '@/features/agenda/components/agenda-parts'
import { AgendaTabs } from '@/features/agenda/components/agenda-tabs'
import { AgendaListClient } from '@/features/agenda/components/agenda-list-client'
import { createEvent, setEventStatus } from '@/features/agenda/actions'
import { getAgendaData } from '@/features/agenda/queries/agenda-list'
import type { AgendaTab } from '@/features/agenda/types'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 20

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; tab?: string }>
}) {
  const sp = await searchParams
  const tab: AgendaTab = sp.tab === 'past' ? 'past' : 'upcoming'
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)
  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1

  await requireProfile()

  const { advisors, upcoming, past, pastTotal } = await getAgendaData(from, to)

  const events = tab === 'past' ? past : upcoming

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Calendario"
        title="Agenda"
        subtitle="Reuniones, visitas y compromisos del equipo."
      />

      <NewEventForm action={createEvent} advisors={advisors} />

      <AgendaTabs tab={tab} />

      <section className="space-y-3">
        {events.length > 0 ? (
          <AgendaListClient
            events={events}
            onStatus={setEventStatus}
            {...(tab === 'past' ? { dim: true } : {})}
          />
        ) : (
          <EmptyState
            icon={<CalendarClock size={32} />}
            title={tab === 'past' ? 'Nada por aquí' : 'Nada agendado'}
            description={
              tab === 'past'
                ? 'Aún no hay eventos pasados ni cerrados.'
                : 'Crea un evento para organizarte con tu equipo.'
            }
          />
        )}

        {tab === 'past' && (
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            total={pastTotal}
            searchParams={sp}
            basePath="/agenda"
          />
        )}
      </section>
    </div>
  )
}
