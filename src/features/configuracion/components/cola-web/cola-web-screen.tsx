import { PageHeader, Stat } from '@/components/ui/ui'
import { AdvisorQueueTable } from './advisor-queue-table'
import type { ColaWebDashboardData } from '@/features/configuracion/queries/cola-web'

export function ColaWebScreen({ data }: { data: ColaWebDashboardData }) {
  const {
    advisors,
    unassignedLast30Days,
    unassignedTotal,
    measurableSinceISO,
  } = data

  const nadieEnLaRueda =
    advisors.length > 0 &&
    advisors.every((a) => !a.hasQueueRow || !a.isEnabled || !a.isAvailable)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cola web"
        subtitle="Reparto de contactos del sitio público entre asesores: quién está en la rueda y quién deja ir clientes."
      />

      <div className="max-w-xs">
        <Stat
          label="Sin asignar (últimos 30 días)"
          value={unassignedLast30Days}
          accent={unassignedLast30Days > 0}
          hint={`${unassignedTotal} en total desde que existe la cola — visitantes que tocaron «Contactar asesor» y se quedaron con el WhatsApp general en vez de una persona.`}
        />
      </div>

      {nadieEnLaRueda && (
        <p className="rounded-lg border border-(--color-rust) bg-(--color-surface) px-4 py-3 text-sm text-(--color-rust-ink)">
          Nadie está en la rueda ahora mismo: todo visitante nuevo cae al
          WhatsApp general.
        </p>
      )}

      <AdvisorQueueTable
        rows={advisors}
        measurableSinceISO={measurableSinceISO}
      />
    </div>
  )
}
