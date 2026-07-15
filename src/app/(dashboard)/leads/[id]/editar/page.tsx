import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { PageHeader, Card, BackLink } from '@/components/ui/ui'
import { LeadForm } from '@/features/leads/components/lead-form'
import { updateLead } from '../../../../../features/leads/actions'
import type { LeadSafe, LeadPhones } from '@/types/database'

export const dynamic = 'force-dynamic'

export default async function EditLeadPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const profile = await requireProfile()
  const supabase = await createClient()

  const [{ data: lead }, { data: phonesRaw }] = await Promise.all([
    supabase
      .from('leads_safe')
      .select('*')
      .eq('id', id)
      .maybeSingle<LeadSafe>(),
    supabase.rpc('get_lead_phones', { p_lead_id: id }),
  ])
  const leadsPhones = phonesRaw as LeadPhones | null
  const phones = leadsPhones?.aux ?? []

  if (!lead) {
    notFound()
  }

  const update = updateLead.bind(null, id)

  return (
    <div className="space-y-6">
      <BackLink href={`/leads/${id}`} label={lead.full_name} />
      <PageHeader kicker="Editar" title={lead.full_name} />
      <Card className="max-w-3xl p-6">
        <LeadForm
          action={update}
          initial={lead}
          initialPhones={phones ?? []}
          initialPrimaryPhone={leadsPhones?.primary ?? null}
          isCreator={profile.id === lead.created_by}
          mode="edit"
        />
      </Card>
    </div>
  )
}
