import { cn } from '@/lib/utils'

/**
 * Chip de etiqueta con el color de la etiqueta (fondo tenue + borde + texto).
 * `className` ajusta layout/padding por contexto; `children` permite añadir
 * controles (p.ej. un botón de quitar) tras el nombre.
 */
export function TagPill({
  tag,
  className,
  children,
}: {
  tag: { name: string; color: string }
  className?: string
  children?: React.ReactNode
}) {
  return (
    <span
      className={cn('rounded-full text-xs font-medium', className)}
      style={{
        background: `${tag.color}20`,
        color: tag.color,
        border: `1px solid ${tag.color}`,
      }}
    >
      {tag.name}
      {children}
    </span>
  )
}
