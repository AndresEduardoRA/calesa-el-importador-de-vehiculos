'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, Clock, Lock, Ship, type LucideIcon } from 'lucide-react'
import type { InboxBucketTone, InboxGroupView } from '../../lib/inbox-buckets'
import { InboxRow } from './inbox-row'

const TONE_CHIP: Record<InboxBucketTone, string> = {
  rust: 'bg-(--color-rust-soft) text-(--color-rust-ink)',
  // No hay variante ámbar de `.badge` y `--color-amber` mide 2,31:1 sobre
  // superficie: mismo apaño que ya documenta `ChainGroupHeader`.
  warn: 'bg-amber-50 text-(--viz-status-warn) dark:bg-amber-500/15',
  copper: 'bg-(--color-copper-soft) text-(--color-copper-ink)',
  pine: 'bg-(--color-pine-soft) text-(--color-pine-ink)',
}

const TONE_ICON: Record<InboxBucketTone, LucideIcon> = {
  rust: Lock,
  warn: Clock,
  copper: Ship,
  pine: Check,
}

/**
 * Un grupo de la Bandeja: encabezado (icono, título, píldora de conteo y la
 * línea que explica por qué el grupo existe) y la tarjeta con sus filas.
 *
 * **La píldora es el total del grupo en TODO el alcance, no las filas que se
 * ven.** Sale de `logistics_inbox_summary()`, que agrega en SQL; las filas
 * llegan acotadas. Contar lo que se ve y presentarlo como total es el error que
 * `ChainGroupHeader` ya documenta, y acá sería peor: la suma de las cuatro
 * píldoras es el subtítulo de la pantalla y el badge de la sidebar.
 *
 * **Un grupo vacío no se dibuja.** Un encabezado con `0` y nada debajo agrega
 * ruido; el cero de esta pantalla ya se dice en el subtítulo y, cuando los
 * cuatro están en cero, en el estado vacío. Es la misma decisión que §E.2 toma
 * para los encabezados de grupo de La cadena — y la opuesta a la de su cinta de
 * fases, donde el cero sí es información.
 */
export function InboxGroup({
  group,
  rowsShown,
  canWriteDocuments,
  canAdvance,
  onAdvance,
}: {
  group: InboxGroupView
  rowsShown: number
  canWriteDocuments: boolean
  canAdvance: boolean
  onAdvance: (
    vehicleId: string,
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>
}) {
  const [expanded, setExpanded] = useState(false)

  if (group.total === 0) {
    return null
  }

  const Icon = TONE_ICON[group.tone]
  const visible = expanded ? group.rows : group.rows.slice(0, rowsShown)
  const remaining = group.total - visible.length
  const canExpand = !expanded && group.rows.length > visible.length

  return (
    <section>
      <div className="mb-2.5 flex items-center gap-2.5">
        <span
          aria-hidden
          className={`flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-md ${TONE_CHIP[group.tone]}`}
        >
          <Icon size={12} strokeWidth={2.3} />
        </span>
        <h2 className="text-[14.5px] font-semibold text-(--color-ink)">
          {group.title}
        </h2>
        <span
          className={`tabular rounded-[10px] px-2 py-0.5 text-xs font-semibold ${TONE_CHIP[group.tone]}`}
        >
          {group.total}
        </span>
        <span className="min-w-0 flex-1 truncate text-[12.5px] text-(--color-ink-faint)">
          {group.porque}
        </span>
      </div>

      <div className="overflow-hidden rounded-[14px] border border-(--color-line) bg-(--color-surface) shadow-theme-sm">
        {visible.map((row) => (
          <InboxRow
            key={row.vehicleId}
            row={row}
            tone={group.tone}
            canWriteDocuments={canWriteDocuments}
            canAdvance={canAdvance}
            onAdvance={onAdvance}
          />
        ))}

        {remaining > 0 ? (
          canExpand ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="block w-full bg-(--color-paper-soft) px-4.5 py-2.5 text-left text-[12.5px] font-medium text-(--color-copper-ink) hover:underline"
            >
              Ver los {remaining} restantes
            </button>
          ) : (
            // El RPC acota las filas por combinación de hechos, así que un
            // grupo muy grande no trae todo. Decirlo y mandar a La cadena es
            // preferible a un «ver más» que despliega menos de lo que promete.
            <Link
              href="/logistica/cadena"
              className="block bg-(--color-paper-soft) px-4.5 py-2.5 text-[12.5px] font-medium text-(--color-copper-ink) hover:underline"
            >
              Ver los {remaining} restantes en La cadena
            </Link>
          )
        ) : null}
      </div>
    </section>
  )
}
