import { Maximize2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  InfoModalButton,
  type InfoModalBullet,
} from '@/features/dashboard/components/info-modal-button'
import { FinanceCardTrigger } from './card-trigger'

export interface FinanceCardInfo {
  label: string
  subtitle?: string
  paragraphs: string[]
  bullets?: InfoModalBullet[]
}

/**
 * La tarjeta clicable de `/finanzas`: título, un dato de cabecera, el "?" que
 * explica el número y el cuerpo.
 *
 * `wide` es el `flex:2 1 400px` del mockup contra el `flex:1 1 340px` del
 * resto. Las dos variantes llevan `min-w-0`: sin eso un ítem flex no baja de
 * su contenido y la fila empuja scroll horizontal en vez de reflowear a una
 * columna.
 *
 * El `<footer>` es la nota al pie que dice qué mide el número — no es
 * decorativa: varias de estas cifras son proxies y sin la línea se leerían como
 * dato contable (mismo criterio que `OwnerCommittedCard`).
 */
export function FinanceCard({
  panelId,
  title,
  headerMeta,
  info,
  wide = false,
  footer,
  children,
}: {
  panelId: string
  title: string
  /** El número o la nota a la derecha del título. */
  headerMeta?: React.ReactNode
  info: FinanceCardInfo
  wide?: boolean
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section
      className={cn(
        'relative flex min-w-0 flex-col rounded-2xl border border-(--color-line) bg-(--color-surface) p-5 transition-colors hover:border-(--color-line-strong)',
        wide ? 'flex-[2_1_400px]' : 'flex-[1_1_340px]',
      )}
    >
      <FinanceCardTrigger panelId={panelId} label={`Ver detalle: ${title}`} />

      <div className="flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 text-[0.9375rem] font-semibold">{title}</h2>
        <div className="flex shrink-0 items-center gap-2.5">
          {headerMeta}
          {/* Por encima del overlay, para que el "?" no abra el drawer. */}
          <span className="relative z-20 inline-flex">
            <InfoModalButton
              label={info.label}
              {...(info.subtitle ? { subtitle: info.subtitle } : {})}
              paragraphs={info.paragraphs}
              {...(info.bullets ? { bullets: info.bullets } : {})}
            />
          </span>
          <Maximize2
            size={13}
            aria-hidden
            className="text-(--color-ink-faint)"
          />
        </div>
      </div>

      <div className="flex flex-1 flex-col">{children}</div>

      {footer && (
        <p className="mt-4 text-xs text-pretty text-(--color-ink-faint)">
          {footer}
        </p>
      )}
    </section>
  )
}
