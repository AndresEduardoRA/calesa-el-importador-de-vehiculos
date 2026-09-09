import { EmptyState } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import type { CountBucket } from '../lib/admin-insights'

/**
 * Tarjeta de distribución en barras (antigüedad de lo trabado, qué documento
 * falta más): mismo layout para las dos, solo cambian los buckets y el copy.
 * El detalle completo vive en su `SectionDrawer` — acá no hay drill-down por
 * barra, solo la foto agregada.
 */
export function AdminInsightCard({
  icon,
  title,
  headerMeta,
  headerAction,
  buckets,
  emptyDescription,
}: {
  icon: React.ReactNode
  title: string
  headerMeta?: string
  headerAction?: React.ReactNode
  buckets: CountBucket[]
  emptyDescription: string
}) {
  const isEmpty = buckets.every((b) => b.count === 0)

  return (
    <section
      className={cn(
        'min-w-0 flex-[1_1_340px] rounded-2xl border border-(--color-line) bg-(--color-surface) p-5',
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          {icon} {title}
        </h2>
        <div className="ml-auto flex shrink-0 items-center gap-2.5">
          {headerMeta && (
            <span className="text-xs text-(--color-ink-faint)">
              {headerMeta}
            </span>
          )}
          {headerAction}
        </div>
      </div>

      {isEmpty ? (
        <div className="mt-4">
          <EmptyState
            icon={icon}
            title="Nada que mostrar"
            description={emptyDescription}
          />
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3.5">
          {buckets.map((bucket) => (
            <div
              key={bucket.label}
              className="grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-3"
            >
              <div className="min-w-0">
                <span className="block truncate text-sm text-(--color-ink-soft)">
                  {bucket.label}
                </span>
                <span className="mt-1.5 block h-2.5 rounded-full bg-(--color-surface-2)">
                  <span
                    className="block h-2.5 rounded-full bg-(--color-copper)"
                    style={{
                      width: `${Math.max(bucket.widthPct, bucket.count > 0 ? 4 : 0)}%`,
                    }}
                  />
                </span>
              </div>
              <span className="tabular text-right text-sm font-medium">
                {bucket.count}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
