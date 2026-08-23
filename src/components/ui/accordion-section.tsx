import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Sección colapsable genérica (detalles secundarios, consultados a veces). */
export function AccordionSection({
  title,
  icon,
  meta,
  defaultOpen = false,
  children,
}: {
  title: string
  icon?: React.ReactNode
  /** Contenido corto a la derecha del título, antes del chevron (ej. "3/3"). */
  meta?: React.ReactNode
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  return (
    <details
      open={defaultOpen}
      className="card group overflow-hidden p-0 [&[open]>summary]:border-b [&[open]>summary]:border-(--color-line)"
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 font-semibold select-none">
        {icon}
        {title}
        {meta && (
          <span className="ml-auto text-xs font-normal text-(--color-ink-faint)">
            {meta}
          </span>
        )}
        <ChevronDown
          size={14}
          className={cn(
            'shrink-0 text-(--color-ink-faint) transition-transform group-open:rotate-180',
            meta ? 'ml-2' : 'ml-auto',
          )}
        />
      </summary>
      <div className="px-5 pb-5 pt-4">{children}</div>
    </details>
  )
}
