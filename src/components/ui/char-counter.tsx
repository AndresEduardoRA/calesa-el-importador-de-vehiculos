/**
 * «123 / 2000» bajo un campo con tope. Se pinta del color de alerta cuando falta poco
 * (`warnAt`, 90 % por defecto) y SOLO entonces se anuncia a un lector de pantalla
 * (`aria-live`): leer el número en cada tecla sería ruido. Enlazalo al campo con
 * `aria-describedby={id}`.
 */
export function CharCounter({
  id,
  length,
  max,
  warnAt = 0.9,
  className = '',
}: {
  id?: string
  length: number
  max: number
  warnAt?: number
  className?: string
}) {
  const near = length >= Math.floor(max * warnAt)
  return (
    <span
      {...(id ? { id } : {})}
      aria-live={near ? 'polite' : 'off'}
      className={`tabular text-[11.5px] ${
        near ? 'text-(--color-rust-ink)' : 'text-(--color-ink-faint)'
      } ${className}`}
    >
      {length} / {max}
      {length >= max && <span className="sr-only"> (tope alcanzado)</span>}
    </span>
  )
}
