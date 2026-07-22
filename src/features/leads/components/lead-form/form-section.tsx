import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/ui'

/** Sección con encabezado del formulario plano de lead (una tarjeta por grupo). */
export function LeadFormSection({
  title,
  hint,
  className,
  children,
}: {
  title: string
  hint?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <Card className={cn('p-5', className)}>
      <div className="mb-4">
        <h2 className="font-semibold">{title}</h2>
        {hint && (
          <p className="mt-0.5 text-xs text-(--color-ink-faint)">{hint}</p>
        )}
      </div>
      {children}
    </Card>
  )
}
