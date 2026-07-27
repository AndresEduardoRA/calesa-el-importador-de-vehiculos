'use client'

import { Card } from '@/components/ui/ui'
import { fmtUsd } from '@/lib/utils'
import type { AppraisalSection } from '@/features/share/lib/quote-appraisal'

/** Desglose línea a línea: costos, CIF, impuestos y póliza. */
export function DesgloseTab({
  sections,
  live,
}: {
  sections: AppraisalSection[]
  live: boolean
}) {
  return (
    <div className="space-y-3">
      {sections.map((s) => (
        <Card key={s.title} className="p-4">
          <h3 className="mb-3 font-semibold">{s.title}</h3>
          <div className="divide-y divide-(--color-line) text-sm">
            {s.items.map((it) => (
              <div
                key={it.label}
                className="flex items-center justify-between gap-2 py-1.5"
              >
                <span className="min-w-0">
                  {it.label}
                  {it.hint && (
                    <span className="ml-1.5 text-xs text-(--color-ink-faint)">
                      ({it.hint})
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-medium tabular-nums">
                  {fmtUsd(it.value, live)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  )
}
