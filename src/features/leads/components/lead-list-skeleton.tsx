import { Card } from '@/components/ui/ui'

/**
 * Silueta de una `LeadListCard` (`lead-list-card.tsx`) mientras carga: mismo
 * `@container` + `@[560px]:flex-row`, mismo `p-4`/`p-5` y mismo ancho de
 * carril, así el layout no salta al llegar la card real. Un solo
 * `animate-pulse` en el `<Card>` alcanza — la opacidad se propaga a los
 * bloques hijos.
 */
function LeadCardSkeleton() {
  return (
    <div className="@container w-full">
      <Card className="flex animate-pulse flex-col overflow-hidden p-0 @[560px]:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
          <div className="flex items-center gap-2">
            <div className="h-[18px] w-40 rounded bg-(--color-surface-2)" />
            <div className="h-5 w-14 rounded bg-(--color-surface-2)" />
          </div>
          <div className="flex items-center gap-4">
            <div className="h-4 w-28 rounded bg-(--color-surface-2)" />
            <div className="h-4 w-24 rounded bg-(--color-surface-2)" />
          </div>
          <div className="border-t border-dashed border-(--color-line) pt-[13px]">
            <div className="h-2.5 w-48 rounded bg-(--color-surface-2)" />
            <div className="mt-2 h-4 w-64 rounded bg-(--color-surface-2)" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-8 w-28 rounded-lg bg-(--color-surface-2)" />
            <div className="h-8 w-8 rounded-lg bg-(--color-surface-2)" />
            <div className="h-8 w-8 rounded-lg bg-(--color-surface-2)" />
          </div>
        </div>
        <div className="flex flex-col justify-between gap-4 bg-(--color-surface-3) p-5 @[560px]:w-[232px] @[560px]:shrink-0">
          <div className="h-7 w-16 rounded bg-(--color-surface-2)" />
          <div className="h-3 w-24 rounded bg-(--color-surface-2)" />
          <div className="h-9 w-full rounded-lg bg-(--color-surface-2)" />
        </div>
      </Card>
    </div>
  )
}

/** 6 filas placeholder para la carga inicial de `/leads` — ver `loading.tsx`. */
export function LeadListSkeleton() {
  return (
    <div className="grid gap-3">
      {Array.from({ length: 6 }, (_, i) => (
        <LeadCardSkeleton key={i} />
      ))}
    </div>
  )
}
