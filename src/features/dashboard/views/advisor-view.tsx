import { getAdvisorReminders } from '@/features/dashboard/queries/advisor-reminders'
import { AdvisorReminders } from '@/features/dashboard/components/advisor-reminders'
import type { FollowUpStatus, Profile } from '@/types/database'

const VALID_STATUSES: FollowUpStatus[] = ['pending', 'completed', 'cancelled']

function parseStatus(value: string | undefined): FollowUpStatus {
  return value != null && VALID_STATUSES.includes(value as FollowUpStatus)
    ? (value as FollowUpStatus)
    : 'pending'
}

/** Perspectiva ASESOR: recordatorios (agenda + seguimientos) + accesos rápidos. */
export async function AdvisorDashboard({
  profile,
  searchParams,
}: {
  profile: Profile
  searchParams: Promise<{ estado?: string }>
}) {
  const { estado } = await searchParams
  const status = parseStatus(estado)
  const { reminders, truncated } = await getAdvisorReminders(profile.id, status)

  return (
    <AdvisorReminders
      reminders={reminders}
      status={status}
      truncated={truncated}
    />
  )
}
