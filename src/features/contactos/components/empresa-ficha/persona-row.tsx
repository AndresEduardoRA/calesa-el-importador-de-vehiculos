import { MessageSquare, Phone } from 'lucide-react'
import { initials } from '@/lib/utils'
import type { EmpresaPersonSummary } from '@/features/contactos/queries/empresas'

export function PersonaRow({ persona }: { persona: EmpresaPersonSummary }) {
  const waHref = persona.phone
    ? `https://wa.me/${persona.phone.replace(/\D/g, '')}`
    : null

  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-(--color-line) bg-(--color-card-bg) p-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-xs font-bold text-(--color-ink-soft)">
        {initials(persona.full_name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] leading-tight font-medium">
          {persona.full_name}
        </p>
        <p className="truncate text-[11.5px] leading-tight text-(--color-ink-faint)">
          {[persona.position, persona.phone].filter(Boolean).join(' · ') || '—'}
        </p>
      </div>
      {persona.phone && (
        <a
          href={`tel:${persona.phone}`}
          aria-label="Llamar"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-(--color-line) text-(--color-ink-soft) hover:bg-(--color-surface-2)"
        >
          <Phone size={14} />
        </a>
      )}
      {waHref && (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="WhatsApp"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-(--color-line) text-(--color-ink-soft) hover:bg-(--color-surface-2)"
        >
          <MessageSquare size={14} />
        </a>
      )}
    </div>
  )
}
