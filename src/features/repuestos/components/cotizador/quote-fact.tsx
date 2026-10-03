/** Un dato del encabezado de la planilla: su rótulo y su valor (un guion si no hay). */
export function QuoteFact({
  label,
  value,
  mono = false,
  testId,
}: {
  label: string
  value: string | null
  mono?: boolean
  testId?: string
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[10.5px] font-medium tracking-[0.08em] uppercase text-(--color-ink-faint)">
        {label}
      </dt>
      <dd
        data-testid={testId}
        className={`m-0 mt-0.5 break-words text-[13px] text-(--color-ink) ${mono ? 'font-mono text-[12px]' : ''}`}
      >
        {value ?? <span className="text-(--color-ink-faint)">—</span>}
      </dd>
    </div>
  )
}
