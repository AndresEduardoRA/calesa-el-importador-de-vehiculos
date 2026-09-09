import Link from 'next/link'
import { cn } from '@/lib/utils'
import { TONE_FILL, TONE_TEXT, type Tone } from '../lib/tone'

export interface DetailRow {
  key: string
  left: string
  sub?: string
  right: string
  rightSub?: string
  tone?: Tone
  /** Si está, el título de la fila es un link a la ficha. */
  href?: string
}

/**
 * Tope de filas visibles. `getReceivables` escanea hasta 500 ventas y el drawer
 * las recibe todas: sin tope, abrirlo pinta 500 filas de golpe para un detalle
 * que se mira, no se audita. Las que se recortan se cuentan y se dicen — el
 * total del encabezado las sigue sumando todas.
 */
const MAX_ROWS = 50

/**
 * La lista del drawer: un punto de color, el nombre con su subtítulo y el monto
 * con el suyo. Es la misma forma para los siete detalles, así que vive acá una
 * sola vez en vez de repetirse por drawer.
 */
export function DetailList({
  rows,
  note,
  empty,
}: {
  rows: DetailRow[]
  /** La aclaración al pie: qué mide y qué no. */
  note: string
  /** Qué decir cuando no hay filas. */
  empty: string
}) {
  const visible = rows.slice(0, MAX_ROWS)

  return (
    <div className="space-y-3">
      {rows.length === 0 ? (
        <p className="rounded border border-dashed border-(--color-line-strong) px-4 py-10 text-center text-sm text-(--color-ink-soft)">
          {empty}
        </p>
      ) : (
        <ul className="divide-y divide-(--color-line)">
          {visible.map((row) => {
            const tone = row.tone ?? 'neutral'
            return (
              <li
                key={row.key}
                className="flex items-baseline justify-between gap-4 py-3"
              >
                <div className="flex min-w-0 items-baseline gap-2.5">
                  <span
                    className={cn(
                      'size-2 shrink-0 translate-y-[-1px] rounded-full',
                      TONE_FILL[tone],
                    )}
                  />
                  <div className="min-w-0">
                    {row.href ? (
                      <Link
                        href={row.href}
                        className="block truncate text-sm font-medium hover:text-(--color-copper-ink)"
                      >
                        {row.left}
                      </Link>
                    ) : (
                      <p className="truncate text-sm font-medium">{row.left}</p>
                    )}
                    {row.sub && (
                      <p className="mt-0.5 truncate text-xs text-(--color-ink-faint)">
                        {row.sub}
                      </p>
                    )}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p
                    className={cn(
                      'tabular text-sm font-semibold',
                      tone === 'neutral'
                        ? 'text-(--color-ink)'
                        : TONE_TEXT[tone],
                    )}
                  >
                    {row.right}
                  </p>
                  {row.rightSub && (
                    <p className="mt-0.5 text-xs text-(--color-ink-faint)">
                      {row.rightSub}
                    </p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {rows.length > visible.length && (
        <p className="text-xs text-(--color-ink-faint)">
          Mostrando {visible.length} de {rows.length}; el total del encabezado
          las suma todas.
        </p>
      )}

      <p className="text-xs text-pretty text-(--color-ink-faint)">{note}</p>
    </div>
  )
}
