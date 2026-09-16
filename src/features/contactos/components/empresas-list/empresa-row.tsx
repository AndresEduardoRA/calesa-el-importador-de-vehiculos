'use client'

import { ChevronRight } from 'lucide-react'
import { initials } from '@/lib/utils'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'

/**
 * `color` lo decide el grupo que la está renderizando, no la empresa: la
 * misma empresa con dos rubros se tiñe distinto en cada uno de sus dos grupos
 * (§2.b de `contactos-rediseno.md`).
 */
export function EmpresaRow({
  empresa,
  color,
  selected,
  onClick,
}: {
  empresa: EmpresaWithCategories
  color: string
  selected: boolean
  onClick: () => void
}) {
  const subtitle = [empresa.city, empresa.country].filter(Boolean).join(' · ')

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected}
      className={`flex w-full items-center gap-2.5 border-b border-(--color-line) px-3.5 py-2.5 text-left transition-colors ${
        selected ? 'bg-(--color-copper-soft)' : 'hover:bg-(--color-surface-2)'
      }`}
    >
      <span
        className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] text-[11.5px] font-bold"
        style={{ background: `${color}1f`, color }}
      >
        {initials(empresa.name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] leading-tight font-medium">
          {empresa.name}
        </p>
        <p className="truncate text-[11.5px] leading-tight text-(--color-ink-faint)">
          {subtitle || '—'}
        </p>
      </div>
      <ChevronRight size={15} className="shrink-0 text-(--color-ink-faint)" />
    </button>
  )
}
