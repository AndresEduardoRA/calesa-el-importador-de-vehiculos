import { Card } from '@/components/ui/ui'

/** Sección con encabezado del formulario plano de lead (una tarjeta por grupo). */
export function LeadFormSection({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <Card className="p-5">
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
