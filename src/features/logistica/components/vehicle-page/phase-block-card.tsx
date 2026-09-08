import type { LucideIcon } from 'lucide-react'

/**
 * La cáscara de las tres tarjetas `Antes` · `Ahora` · `Después`.
 *
 * Son la respuesta a "¿qué pasó, qué falta hoy, qué viene?" y por eso van
 * juntas y en ese orden: la pantalla vieja mostraba el inventario completo de
 * todo lo que existe para el vehículo, y había que armar esa respuesta a mano
 * leyendo cuatro paneles.
 *
 * Dos cosas del prototipo que son deliberadas y conviene no "arreglar":
 * `Después` va sobre fondo hundido (`--color-paper-soft`) porque todavía no
 * pasó, y `Ahora` es la única con borde de color y con acción — si las tres
 * pesaran igual, la tarjeta que importa dejaría de destacarse.
 */
export type PhaseBlockTone = 'neutral' | 'alert' | 'recessed'

const CARD_CLASS: Record<PhaseBlockTone, string> = {
  neutral: 'border-(--color-line) bg-(--color-surface)',
  alert: 'border-(--color-rust)/30 bg-(--color-surface)',
  recessed: 'border-(--color-line) bg-(--color-paper-soft)',
}

const KICKER_CLASS: Record<PhaseBlockTone, string> = {
  neutral: 'text-(--color-pine-ink)',
  alert: 'text-(--color-rust-ink)',
  recessed: 'text-(--color-ink-faint)',
}

export function PhaseBlockCard({
  kicker,
  icon: Icon,
  tone,
  children,
  footer,
}: {
  kicker: string
  icon: LucideIcon
  tone: PhaseBlockTone
  children: React.ReactNode
  /** El CTA, cuando la tarjeta tiene uno. Solo `Ahora` lo usa. */
  footer?: React.ReactNode
}) {
  return (
    <section
      className={`flex flex-col rounded-xl border px-4 py-3.5 ${CARD_CLASS[tone]}`}
    >
      <h3
        className={`mb-3 flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.1em] uppercase ${KICKER_CLASS[tone]}`}
      >
        <Icon size={12} strokeWidth={2.4} aria-hidden />
        {kicker}
      </h3>
      <div className="flex flex-1 flex-col gap-2.5">{children}</div>
      {footer ? <div className="mt-3">{footer}</div> : null}
    </section>
  )
}

/** Tono de un ítem. El punto es refuerzo; el texto dice lo mismo por su cuenta. */
export type PhaseItemTone = 'done' | 'blocking' | 'expected' | 'muted'

const DOT_CLASS: Record<PhaseItemTone, string> = {
  done: 'bg-(--color-pine)',
  blocking: 'bg-(--color-rust)',
  // El ámbar no tiene token `-ink`, así que como PUNTO va el hue de estado de
  // viz, que es el que el tema define para "atención sin alarma".
  expected: 'bg-(--viz-status-warn)',
  muted: 'bg-(--color-line-strong)',
}

const TEXT_CLASS: Record<PhaseItemTone, string> = {
  done: 'text-(--color-ink-soft)',
  blocking: 'font-semibold text-(--color-ink)',
  expected: 'text-(--color-ink-soft)',
  muted: 'text-(--color-ink-soft)',
}

export function PhaseBlockItem({
  tone,
  children,
  action,
}: {
  tone: PhaseItemTone
  children: React.ReactNode
  /**
   * Acción del ítem (la subida tipada de `Ahora`). Va **debajo** del texto y no
   * al lado: en una columna de ~190 px —el ancho que el prototipo le da a cada
   * tarjeta— un botón al costado deja la frase en una palabra por línea.
   */
  action?: React.ReactNode
}) {
  return (
    <div className="flex items-start gap-2">
      <span
        className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASS[tone]}`}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <p className={`text-[12.5px] leading-relaxed ${TEXT_CLASS[tone]}`}>
          {children}
        </p>
        {action ? <div className="mt-1.5">{action}</div> : null}
      </div>
    </div>
  )
}

/** Lo que dice una tarjeta cuando no tiene nada que decir. Nunca queda vacía. */
export function PhaseBlockEmpty({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[12.5px] leading-relaxed text-(--color-ink-faint)">
      {children}
    </p>
  )
}
