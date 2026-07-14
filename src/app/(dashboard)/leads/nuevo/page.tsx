import { requireProfile } from '@/features/auth/lib/auth'
import { PageHeader, Card, BackLink } from '@/components/ui/ui'
import { LeadForm } from '@/features/leads/components/lead-form'
import { createLead } from '../../../../features/leads/actions'

export const dynamic = 'force-dynamic'

export default async function NewLeadPage() {
  await requireProfile()

  return (
    <div className="space-y-6">
      <BackLink href="/leads" label="Leads" />
      <PageHeader kicker="Cartera" title="Nuevo lead" />
      <Card className="max-w-3xl p-6">
        <LeadForm action={createLead} mode="create" />
      </Card>
    </div>
  )
}
