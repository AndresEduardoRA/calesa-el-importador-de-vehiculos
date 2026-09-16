export function GrupoHeader({
  name,
  color,
  count,
}: {
  name: string
  color: string
  count: number
}) {
  return (
    <div className="flex items-center gap-2 bg-(--color-surface-3) px-3.5 py-1.5">
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: color }}
      />
      <span className="flex-1 text-xs font-semibold tracking-wide text-(--color-ink-soft)">
        {name}
      </span>
      <span className="font-mono text-[11px] text-(--color-ink-faint)">
        {count}
      </span>
    </div>
  )
}
