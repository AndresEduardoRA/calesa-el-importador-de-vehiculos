import Link from 'next/link'
import { ArrowUpRight, type LucideIcon } from 'lucide-react'

export type SectionCardTone = 'copper' | 'pine' | 'rust' | 'neutral'

const TILE_TONE: Record<SectionCardTone, string> = {
  copper: 'bg-(--color-copper-soft) text-(--color-copper-ink)',
  pine: 'bg-(--color-pine-soft) text-(--color-pine-ink)',
  rust: 'bg-(--color-rust-soft) text-(--color-rust-ink)',
  neutral: 'bg-(--color-surface-3) text-(--color-ink-soft)',
}

/** Una tarjeta de la grilla "Secciones" del hub — icono, título, subtítulo,
 * metadatos reales y la ruta destino en mono, como en el prototipo. */
export function SectionCard({
  title,
  sub,
  meta,
  route,
  icon: Icon,
  tone,
}: {
  title: string
  sub: string
  meta: string[]
  route: string
  icon: LucideIcon
  tone: SectionCardTone
}) {
  return (
    <Link
      href={route}
      className="card flex flex-col items-start p-5 text-left transition hover:border-(--color-copper)"
    >
      <div className="flex w-full items-start justify-between gap-2.5">
        <div
          className={`flex h-10 w-10 flex-none items-center justify-center rounded-[11px] ${TILE_TONE[tone]}`}
        >
          <Icon size={19} />
        </div>
        <ArrowUpRight
          size={16}
          className="mt-1 flex-none text-(--color-ink-faint)"
        />
      </div>
      <p className="m-0 mt-3.5 text-[15.5px] font-semibold tracking-tight">
        {title}
      </p>
      <p className="m-0 mt-1 text-[13px] leading-relaxed text-(--color-ink-soft)">
        {sub}
      </p>
      <div className="mt-3.5 flex w-full flex-wrap items-center gap-1.5 border-t border-(--color-line) pt-3">
        {meta.map((m) => (
          <span
            key={m}
            className="rounded-md bg-(--color-surface-3) px-2 py-0.5 text-[11.5px] text-(--color-ink-soft)"
          >
            {m}
          </span>
        ))}
        <span className="ml-auto font-mono text-[10.5px] text-(--color-ink-faint)">
          {route}
        </span>
      </div>
    </Link>
  )
}
