import { Phone } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { AcquireButton } from '@/features/leads/components/lead-detail'
import type { ActionResult } from '@/features/leads/types'
import type { LeadDetail } from '@/features/leads/queries/lead-detail'

export function LeadContactCard({
  leadPhones,
  fallbackPhone,
  hasAccess,
  onAcquire,
}: {
  leadPhones: LeadDetail['leadPhones']
  fallbackPhone: string | null
  hasAccess: boolean
  onAcquire: () => Promise<ActionResult>
}) {
  return (
    <Card className="p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <Phone size={16} className="text-(--color-copper)" />
        Contacto
      </h2>

      {leadPhones?.full_access ? (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm">
            <Phone size={13} className="text-(--color-copper)" />
            <a
              href={`https://wa.me/${leadPhones.primary.replace(/\D/g, '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="tabular font-medium hover:text-(--color-copper) hover:underline"
            >
              {leadPhones.primary}
            </a>
          </div>
          {leadPhones.aux.map((p) => (
            <div key={p.id} className="flex items-center gap-2 text-sm">
              <Phone size={13} className="text-(--color-copper)" />
              <a
                href={`https://wa.me/${p.phone.replace(/\D/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="tabular font-medium hover:text-(--color-copper) hover:underline"
              >
                {p.phone}
              </a>
              {p.label && (
                <span className="text-xs text-(--color-ink-faint)">
                  ({p.label})
                </span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="tabular text-sm text-(--color-ink-soft)">
          {leadPhones?.primary ?? fallbackPhone ?? 'Oculto'}
        </p>
      )}

      {!hasAccess && (
        <div className="mt-3 rounded border border-dashed border-(--color-line-strong) bg-(--color-surface-2) p-3 text-sm text-(--color-ink-soft)">
          No tienes acceso a este lead.
          <span className="mt-2 block">
            <AcquireButton onAcquire={onAcquire} />
          </span>
        </div>
      )}
    </Card>
  )
}
