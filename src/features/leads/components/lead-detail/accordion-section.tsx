import { ChevronDown } from 'lucide-react'

/** Sección colapsable de la ficha lateral del lead (detalles consultados a veces). */
export function AccordionSection({
  title,
  icon,
  defaultOpen = false,
  children,
}: {
  title: string
  icon?: React.ReactNode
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
        <ChevronDown
          size={14}
          className="ml-auto shrink-0 text-(--color-ink-faint) transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="px-5 pb-5 pt-4">{children}</div>
    </details>
  )
}
