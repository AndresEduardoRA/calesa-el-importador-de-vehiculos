'use client'

import { UserRound } from 'lucide-react'
import { SearchCombobox } from '@/components/ui/search-combobox'
import { initials, roleLabelOf } from '@/lib/utils'
import { searchContactProfiles } from '@/features/contactos/actions/profile-search-actions'
import type { Profile } from '@/types/database'

export type ProfilePick = { id: string; full_name: string; role: string } | null

type ProfileResult = Pick<Profile, 'id' | 'full_name' | 'role'>

export function ProfileCombobox({
  value,
  onChange,
}: {
  value: ProfilePick
  onChange: (v: ProfilePick) => void
}) {
  return (
    <SearchCombobox<ProfileResult, NonNullable<ProfilePick>>
      value={value}
      onChange={onChange}
      minChars={2}
      onSearch={(query, offset) => searchContactProfiles(query, offset)}
      toValue={(p) => ({ id: p.id, full_name: p.full_name, role: p.role })}
      renderItem={(p) => (
        <>
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-xs font-semibold text-(--color-ink-soft)">
            {initials(p.full_name)}
          </div>
          <div className="min-w-0 text-left">
            <p className="truncate text-sm">{p.full_name}</p>
            <p className="text-xs text-(--color-ink-faint)">
              {roleLabelOf(p.role)}
            </p>
          </div>
        </>
      )}
      getTriggerLabel={(p) => `${p.full_name} · ${roleLabelOf(p.role)}`}
      triggerIcon={
        <UserRound size={14} className="shrink-0 text-(--color-ink-faint)" />
      }
      triggerPlaceholder="Sin vincular"
      nullOptionLabel="Sin vincular"
      searchPlaceholder="Buscar usuario por nombre…"
      emptyLabel="Sin resultados"
      minCharsLabel="Escribe al menos 2 caracteres"
    />
  )
}
