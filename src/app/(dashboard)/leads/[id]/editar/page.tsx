import { notFound } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { PageHeader, Card, BackLink } from '@/components/ui/ui'
import { LeadForm } from '@/features/leads/components/lead-form'
import { getLeadForEdit } from '@/features/leads/queries/lead-edit'
import { updateLead } from '@/features/leads/actions'

export const dynamic = 'force-dynamic'

export default async function EditLeadPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const profile = await requireProfile()

  const data = await getLeadForEdit(id)
  if (!data) {
    notFound()
  }
  const { lead, phones, primaryPhone } = data

  const update = updateLead.bind(null, id)

  return (
    <div className="space-y-6">
      <BackLink href={`/leads/${id}`} label={lead.full_name} />
      <PageHeader kicker="Editar" title={lead.full_name} />
      <Card className="max-w-3xl p-6">
        <LeadForm
          action={update}
          initial={lead}
          initialPhones={phones}
          initialPrimaryPhone={primaryPhone}
          isCreator={profile.id === lead.created_by}
          mode="edit"
        />
      </Card>
    </div>
  )
}
