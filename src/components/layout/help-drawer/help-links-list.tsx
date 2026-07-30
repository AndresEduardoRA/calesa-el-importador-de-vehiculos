'use client'

import { ExternalLink } from 'lucide-react'
import type { HelpLink } from '@/types/database'

/** Vista de lectura del drawer: los links que este usuario ve, sin gestión. */
export function HelpLinksList({ links }: { links: HelpLink[] }) {
  if (links.length === 0) {
    return (
      <p className="text-sm text-(--color-ink-faint)">Sin links de ayuda.</p>
    )
  }

  return (
    <ul className="space-y-1.5">
      {links.map((l) => (
        <li key={l.id}>
          <a
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 rounded border border-(--color-line) px-3 py-2 text-sm transition-colors hover:border-(--color-copper)/60 hover:text-(--color-copper)"
          >
            <span className="truncate">{l.name}</span>
            <ExternalLink
              size={14}
              className="shrink-0 text-(--color-ink-faint)"
            />
          </a>
        </li>
      ))}
    </ul>
  )
}
