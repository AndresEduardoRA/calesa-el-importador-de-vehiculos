import { Check, X } from 'lucide-react'
import { publicProfileSiteChecks } from '@/features/configuracion/lib/public-profile'
import type { Profile } from '@/types/database'

/**
 * «Aparece en el sitio: sí/no, y por qué no». Presentacional: todo sale de
 * `publicProfileSiteChecks`, que repite las condiciones de `web.asesores`.
 */
export function PublicProfileChecklist({ user }: { user: Profile }) {
  const { checks, appears } = publicProfileSiteChecks(user)

  return (
    <div className="space-y-1.5" data-testid="public-profile-checklist">
      <p className="flex items-center gap-2 text-[13px] text-(--color-ink)">
        <strong>Aparece en la página de asesores:</strong>
        <span className={`badge ${appears ? 'badge-pine' : 'badge-rust'}`}>
          {appears ? 'Sí' : 'No'}
        </span>
      </p>
      <ul className="space-y-0.5">
        {checks.map((c) => (
          <li
            key={c.key}
            data-ok={c.ok}
            className={`flex items-start gap-1.5 text-xs ${
              c.ok ? 'text-(--color-pine-ink)' : 'text-(--color-rust-ink)'
            }`}
          >
            {c.ok ? (
              <Check size={12} className="mt-0.5 shrink-0" />
            ) : (
              <X size={12} className="mt-0.5 shrink-0" />
            )}
            <span>{c.label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
