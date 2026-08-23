import { Card } from '@/components/ui/ui'
import { cn } from '@/lib/utils'

/**
 * Chrome común de las tarjetas del panel: `Card` del proyecto + título, bajada
 * y una nota al pie opcional. Existe para que las siete tarjetas compartan
 * espaciado y jerarquía tipográfica y el panel se lea como parte de la app.
 *
 * `note` es el lugar donde una tarjeta declara su propio límite (qué filtros no
 * puede honrar, si la cifra viene recortada). Va al pie y no al título porque
 * es una salvedad, no el encabezado.
 */
export function PanelCard({
  title,
  hint,
  note,
  className,
  children,
}: {
  title: string
  hint?: string
  note?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <Card className={cn('flex h-full flex-col p-5', className)}>
      <div>
        <h2 className="text-sm font-semibold text-(--color-ink)">{title}</h2>
        {hint && (
          <p className="mt-1 text-xs text-(--color-ink-faint)">{hint}</p>
        )}
      </div>

      <div className="mt-4 flex-1">{children}</div>

      {note && (
        <p className="mt-4 border-t border-(--color-line) pt-3 text-[11px] leading-relaxed text-(--color-ink-faint)">
          {note}
        </p>
      )}
    </Card>
  )
}
