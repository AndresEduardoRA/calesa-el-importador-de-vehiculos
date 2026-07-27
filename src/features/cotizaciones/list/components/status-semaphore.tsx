import { STATUS_LABEL } from '@/features/cotizaciones/constants'

/**
 * Semáforo de estado: invalid → rojo, reportes pendientes (reports_count > 0
 * y no invalid) → amarillo, resto → verde. Las luces inactivas quedan atenuadas.
 */
export function StatusSemaphore({
  status,
  reportsCount,
}: {
  status: string
  reportsCount?: number | null
}) {
  const active =
    status === 'invalid' ? 'red' : (reportsCount ?? 0) > 0 ? 'yellow' : 'green'
  const dot = (key: 'red' | 'yellow' | 'green', color: string) => (
    <span
      key={key}
      className="h-2.5 w-2.5 rounded-full transition-opacity"
      style={{ background: color, opacity: active === key ? 1 : 0.07 }}
    />
  )
  return (
    <div
      className="flex flex-col items-center gap-1"
      title={STATUS_LABEL[status] ?? status}
      aria-label={`Estado: ${STATUS_LABEL[status] ?? status}`}
    >
      {dot('green', 'var(--color-pine)')}
      {dot('yellow', 'var(--color-amber)')}
      {dot('red', 'var(--color-rust)')}
    </div>
  )
}
