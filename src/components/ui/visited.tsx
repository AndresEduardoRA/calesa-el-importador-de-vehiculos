import { Eye } from 'lucide-react'
import { relativeTime } from '@/lib/dates'

/**
 * Marcas visuales de "ya lo abriste" en las cards de los listados, al estilo
 * del historial del navegador. Cuatro señales que se refuerzan: punto, título
 * púrpura, fondo tenue y chip.
 *
 * Presentacional puro, sin hooks: quién lee el historial es el contenedor del
 * listado (`useVisitedSnapshot`), que baja `visitedAt` por props. Así las cards
 * que hoy son Server Components no hace falta convertirlas a cliente.
 *
 * Los colores salen de `--color-visited` / `--color-visited-soft`
 * (`globals.css`), que sí tienen override en `.dark` — a diferencia de
 * `--color-theme-purple-500`, que no lo tiene.
 */

/** Punto delante del título. `shrink-0` porque el título suele ser `truncate`. */
export function VisitedDot() {
  return (
    <span
      aria-hidden
      className="inline-block size-1.5 shrink-0 rounded-full bg-(--color-visited)"
    />
  )
}

/** Chip "Visto"; el tooltip dice cuándo. */
export function VisitedBadge({ at }: { at: number }) {
  return (
    <span
      className="badge inline-flex shrink-0 items-center gap-1 border-(--color-visited)/40 bg-(--color-visited)/15 text-(--color-visited)"
      title={`Visto ${relativeTime(new Date(at).toISOString())}`}
    >
      <Eye size={11} />
      Visto
    </span>
  )
}

/**
 * Fondo y borde del contenedor.
 *
 * Sobre una card con la clase `.card` basta con concatenarlo: `.card` vive en
 * `@layer components` y las utilidades siempre le ganan, y las variantes
 * `hover:` siguen ganándole a esto. Pero **no lo acumules sobre un
 * `bg-*`/`border-*` suelto** — `cn()` del repo no hace tailwind-merge, así que
 * dos utilidades del mismo prop resolverían por orden en el CSS generado. En
 * esos casos usa el ternario: `visited ? visitedCardClass(true) : 'bg-…'`.
 */
export function visitedCardClass(visited: boolean): string {
  return visited ? 'border-(--color-visited)/35 bg-(--color-visited-soft)' : ''
}

/** Color del título. */
export function visitedTitleClass(visited: boolean): string {
  return visited ? 'text-(--color-visited)' : ''
}
