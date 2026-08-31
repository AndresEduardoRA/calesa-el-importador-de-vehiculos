import { Bookmark, Eye } from 'lucide-react'
import { relativeTime } from '@/lib/dates'

/**
 * Marcas visuales de "ya lo abriste" en las cards de los listados, al estilo
 * del historial del navegador. Cinco señales, cuatro que se refuerzan (punto,
 * título púrpura, fondo tenue y chip) más una quinta que REEMPLAZA a la
 * cuarta en una sola card por kind: "último visto" (`last`, ver más abajo).
 *
 * Presentacional puro, sin hooks: quién lee el historial es el contenedor del
 * listado (`useVisitedSnapshot`), que baja `visitedAt` por props. Así las cards
 * que hoy son Server Components no hace falta convertirlas a cliente.
 *
 * Los colores salen de `--color-visited` / `--color-visited-soft`
 * (`globals.css`), que sí tienen override en `.dark` — a diferencia de
 * `--color-theme-purple-500`, que no lo tiene.
 *
 * **Geometría**: el chip nunca puede cambiar la altura de una card ni mover
 * un elemento de lugar según esté visitada o no. Las cards con foto o
 * cabecera de altura fija lo superponen `absolute` sobre esa cabecera (ver
 * `vehicle-card.tsx`); las que no tienen esa cabecera usan `VisitedBadgeSlot`
 * de abajo, que reserva el espacio siempre en vez de montar el chip
 * condicionalmente.
 *
 * **Sobre foto** (`onImage` en `VisitedBadge`): el fondo traslúcido normal
 * (`--color-visited-soft` al 15%) asume que detrás hay `--color-surface`,
 * previsible por tema. Sobre la portada de un vehículo eso no es cierto —el
 * color de atrás es el de la foto, cualquiera— así que un fondo alfa se
 * vuelve ilegible sobre capot blanco, cielo o estudio claro. `onImage` cambia
 * a `--color-visited-chip-bg`/`--color-last-visited-chip-bg` (`globals.css`):
 * la misma mezcla pero fijada como color opaco, no alfa, así que no depende
 * de lo que haya debajo. Solo lo usan las tres cards con foto de los
 * listados de vehículos; `VisitedBadgeSlot` no lo necesita porque ninguno de
 * sus consumidores tiene cabecera de imagen.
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

/**
 * Chip "Visto"; el tooltip dice cuándo.
 *
 * `last`: la card es el "último visto" de su kind (`useLastVisitedAt`, uno
 * solo a la vez, salta de card a card al navegar). REEMPLAZA el contenido
 * del chip (ícono, texto y color) en vez de agregar un chip aparte — la card
 * de "último visto" ya está "vista" por definición, así que un segundo chip
 * sería literalmente el cuarto adorno apilado sobre las cuatro señales
 * existentes. Se evaluó en su lugar un anillo/borde de card distinto, y se
 * descartó: `visitedCardClass(true)` ya deja puesto un borde/fondo por estar
 * "visto", así que un color de borde adicional volvería a pisar la misma
 * propiedad CSS que el propio `visitedCardClass` advierte no acumular con
 * `cn()` (no hace tailwind-merge) — y un cambio de color en toda la card se
 * lee como "más intenso", no como marcador de posición. El punto y el color
 * del título NO cambian con `last`: siguen en el púrpura normal de
 * "visitado", porque la distinción que hay que comunicar es solo "acá me
 * quedé", y limitarla al chip evita que se lea como un visto más intenso.
 */
export function VisitedBadge({
  at,
  last = false,
  onImage = false,
}: {
  at: number
  last?: boolean | undefined
  /** Va sobre una foto de fondo arbitrario: fondo opaco en vez de alfa. */
  onImage?: boolean | undefined
}) {
  if (last) {
    return (
      <span
        className={
          onImage
            ? 'badge inline-flex shrink-0 items-center gap-1 border-(--color-last-visited)/60 bg-(--color-last-visited-chip-bg) text-(--color-last-visited)'
            : 'badge inline-flex shrink-0 items-center gap-1 border-(--color-last-visited)/40 bg-(--color-last-visited)/15 text-(--color-last-visited)'
        }
        title={`Último visto ${relativeTime(new Date(at).toISOString())}`}
      >
        <Bookmark size={11} />
        Último visto
      </span>
    )
  }
  return (
    <span
      className={
        onImage
          ? 'badge inline-flex shrink-0 items-center gap-1 border-(--color-visited)/60 bg-(--color-visited-chip-bg) text-(--color-visited)'
          : 'badge inline-flex shrink-0 items-center gap-1 border-(--color-visited)/40 bg-(--color-visited)/15 text-(--color-visited)'
      }
      title={`Visto ${relativeTime(new Date(at).toISOString())}`}
    >
      <Eye size={11} />
      Visto
    </span>
  )
}

/**
 * Envoltorio de `VisitedBadge` para cards sin cabecera de altura fija: monta
 * el chip siempre (nunca `{cond && <VisitedBadge/>}`) y alterna
 * `visibility:hidden` (`invisible`) según corresponda, para que el chip
 * reserve su espacio incluso cuando no se ve — así la card nunca cambia de
 * alto ni de punto de wrap por estar visitada o no. `at ?? 0` en vez de
 * `Date.now()` evita drift de hidratación servidor/cliente; no importa qué
 * timestamp lleve el chip invisible. `invisible` (a diferencia de
 * `opacity-0`) también saca el nodo del árbol de accesibilidad solo, sin
 * necesitar `aria-hidden` a mano.
 *
 * El ancho reservado es el de "Último visto" (el más ancho de los dos, por
 * el ícono `Bookmark` y el texto más largo), no el del chip que le toca
 * mostrar en este render: dos `<span>` apilados en la misma celda de grid
 * (`inline-grid` + `col-start-1 row-start-1` en ambos). Uno queda siempre
 * `invisible` con el contenido más ancho fijo — sólo fija el ancho de la
 * columna, nunca se ve — y el otro es el chip real, que alterna `invisible`
 * como antes. Sin esto, cuando el puntero de "último visto" salta de una
 * card a otra (`useLastVisitedAt`), la card que lo gana pasa de "Visto" a
 * "Último visto" y ensancha su slot — eso puede reenganchar el wrap de toda
 * la fila en pantallas angostas con título largo.
 */
export function VisitedBadgeSlot({
  at,
  last = false,
}: {
  at: number | null
  last?: boolean | undefined
}) {
  return (
    <span className="relative inline-grid">
      <span className="invisible col-start-1 row-start-1" aria-hidden>
        <VisitedBadge at={0} last />
      </span>
      <span
        className={`col-start-1 row-start-1 ${at == null ? 'invisible' : ''}`}
      >
        <VisitedBadge at={at ?? 0} last={last} />
      </span>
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
