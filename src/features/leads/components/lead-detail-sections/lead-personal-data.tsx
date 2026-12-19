import { Fragment } from 'react'
import { GENDER_LABEL } from '@/features/leads/lib/gender-label'
import type { LeadDetail } from '@/features/leads/queries/lead-detail'

function personalRows(lead: LeadDetail['lead']): [string, string][] {
  const rows: [string, string | null][] = [
    ['Edad', lead.age ? String(lead.age) : null],
    ['Género', lead.gender ? (GENDER_LABEL[lead.gender] ?? lead.gender) : null],
    ['Ubicación', [lead.city, lead.country].filter(Boolean).join(', ')],
    ['Dirección', lead.address],
  ]
  return rows.filter((row): row is [string, string] => !!row[1])
}

export function hasPersonalData(lead: LeadDetail['lead']): boolean {
  return personalRows(lead).length > 0
}

export function LeadPersonalData({ lead }: { lead: LeadDetail['lead'] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      {personalRows(lead).map(([label, value]) => (
        <Fragment key={label}>
          <dt className="text-(--color-ink-soft)">{label}</dt>
          <dd className="text-right break-words">{value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}
