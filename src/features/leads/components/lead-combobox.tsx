'use client'

import { UserRound } from 'lucide-react'
import { SearchCombobox } from '@/components/ui/search-combobox'
import { searchLeads } from '@/features/leads/actions'

interface LeadValue {
  id: string
  name: string
}
interface LeadResult {
  id: string
  full_name: string
}

/** Combobox de búsqueda de leads, sobre `searchLeads()` (`leads_safe`). */
export function LeadCombobox({
  value,
  onChange,
}: {
  value: LeadValue | null
  onChange: (v: LeadValue | null) => void
}) {
  return (
    <SearchCombobox<LeadResult, LeadValue>
      value={value}
      onChange={onChange}
      minChars={0}
      onSearch={async (query, offset) => {
        const res = await searchLeads(query, offset)
        return { items: res.leads, hasMore: res.hasMore }
      }}
      toValue={(l) => ({ id: l.id, name: l.full_name })}
      renderItem={(l) => l.full_name}
      getTriggerLabel={(v) => v.name}
      triggerIcon={
        <UserRound size={14} className="shrink-0 text-(--color-ink-faint)" />
      }
      triggerPlaceholder="Elegir lead…"
      drawerTitle="Elegir lead"
      nullOptionLabel="Ninguno"
      searchPlaceholder="Buscar lead…"
      emptyLabel="Sin resultados"
    />
  )
}
