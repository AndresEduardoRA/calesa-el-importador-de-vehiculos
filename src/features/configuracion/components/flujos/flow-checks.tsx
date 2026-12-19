import {
  Ban,
  CircleAlert,
  Clock,
  Hourglass,
  Info,
  Check,
  Ship,
  TriangleAlert,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { FlowCheck } from '@/features/configuracion/lib/flow-model'

const TONE_CLASS: Record<FlowCheck['tone'], string> = {
  rust: 'badge badge-rust',
  copper: 'badge badge-copper',
  pine: 'badge badge-pine',
}

const ICON: Record<string, typeof Ban> = {
  'sin-salida': Ban,
  'orden-duplicado': CircleAlert,
  inalcanzable: Ban,
  acumula: CircleAlert,
  umbral: Clock,
  'sin-requisito': Info,
  'solo-avisan': Info,
  'esperas-cruzadas': Hourglass,
  'espera-jubilada': Hourglass,
  'llegada-cliente': Ship,
}

/**
 * La franja «Revisar»: lo que está mal o pendiente en la configuración, contado
 * sobre los mismos arrays que dibuja el resto de la pantalla.
 *
 * Los tonos son las tres clases de badge del tema (`.claude/rules/ui.md`), no colores
 * escritos a mano: resuelven el modo oscuro y el contraste de texto por su
 * cuenta.
 */
export function FlowChecks({
  checks,
  onOpenPhase,
}: {
  checks: FlowCheck[]
  /** Abre una fase en el inspector: las líneas que apuntan a una fase (`stateId`) la ofrecen como enlace. */
  onOpenPhase?: (stateId: string) => void
}) {
  if (checks.length === 0) {
    return null
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-[11px] font-semibold tracking-[0.09em] text-(--color-ink-faint) uppercase">
        Revisar
      </span>
      {checks.map((c) => {
        const Icon =
          c.key === 'sin-salida' && c.tone === 'pine'
            ? Check
            : c.stateId != null
              ? TriangleAlert
              : (ICON[c.key] ?? Info)
        const stateId = c.stateId
        if (stateId != null && onOpenPhase) {
          return (
            <button
              key={c.key}
              type="button"
              data-testid="check-phase"
              onClick={() => onOpenPhase(stateId)}
              title="Abrir la fase en el inspector"
              className={cn(
                TONE_CLASS[c.tone],
                'cursor-pointer gap-1.5 underline-offset-2 hover:underline',
              )}
            >
              <Icon size={11} className="flex-none" />
              {c.label}
            </button>
          )
        }
        return (
          <span key={c.key} className={cn(TONE_CLASS[c.tone], 'gap-1.5')}>
            <Icon size={11} className="flex-none" />
            {c.label}
          </span>
        )
      })}
    </div>
  )
}
