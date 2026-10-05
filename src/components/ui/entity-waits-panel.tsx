import {
  CircleCheck,
  CircleSlash,
  Hourglass,
  Info,
  TriangleAlert,
  Wrench,
} from 'lucide-react'
import type { ComponentType } from 'react'
import { cn } from '@/lib/utils'
import type { WaitEntry, WaitEntryKind } from '@/lib/entity-waits'

/** El ícono de cada clase y el color con que se lo pinta: atención en copper/rust, cumplida en pine, el resto neutro. */
const KIND_ICON: Record<
  WaitEntryKind,
  { Icon: ComponentType<{ size?: number; className?: string }>; tone: string }
> = {
  blocks: { Icon: Hourglass, tone: 'text-(--color-rust-ink)' },
  'late-pending': { Icon: TriangleAlert, tone: 'text-(--color-copper-ink)' },
  met: { Icon: CircleCheck, tone: 'text-(--color-pine-ink)' },
  warns: { Icon: Info, tone: 'text-(--color-ink-faint)' },
  'not-applicable': { Icon: CircleSlash, tone: 'text-(--color-ink-faint)' },
}

/**
 * El panel de esperas de la ficha de una entidad (vehículo USA o unidad China) a sus repuestos
 * (H10, docs/auditoria-coherencia.md): lo que **frena**, por qué una espera bloqueante **no aplica**
 * (el proyecto de repuestos se cerró o sus repuestos pasaron a stock, y quién y cuándo) y, aparte, las
 * esperas de una fase que la entidad ya pisó y hoy tienen repuestos pendientes: no frenan —la espera se
 * evalúa sólo al entrar— pero la ficha lo dice. Lo cumplido, lo que sólo avisa y lo que nunca tuvo qué
 * esperar no se muestra (`buildWaitEntries`): la ficha de una entidad con esperas por todas partes se ve
 * igual que sin ellas. El componente sabe pintar las cinco clases.
 *
 * **No frena nada ni es una acción**: lo que muestra lo calculó la base (`vehicle_wait_status`,
 * `china_unit_wait_status`) y `buildWaitEntries()` sólo lo clasifica y lo redacta. Presentacional: lo
 * monta cada ficha con lo que su página leyó. Sin entradas no renderiza nada.
 */
export function EntityWaitsPanel({
  entries,
  className,
}: {
  entries: readonly WaitEntry[]
  className?: string
}) {
  if (entries.length === 0) {
    return null
  }
  return (
    <section
      aria-label="Esperas a Repuestos"
      data-testid="entity-waits"
      className={cn(
        'rounded-xl border border-(--color-line) bg-(--color-card-bg) px-4 py-3',
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <Wrench
          size={14}
          className="flex-none text-(--color-ink-faint)"
          aria-hidden
        />
        <h3 className="m-0 text-[13px] font-semibold text-(--color-ink)">
          Esperas a Repuestos
        </h3>
      </div>
      <ul className="m-0 mt-2 list-none space-y-2.5 p-0">
        {entries.map((entry) => {
          const { Icon, tone } = KIND_ICON[entry.kind]
          return (
            <li
              key={entry.id}
              data-testid="entity-wait"
              data-kind={entry.kind}
              className="flex items-start gap-2"
            >
              <Icon
                size={14}
                className={cn('mt-0.5 flex-none', tone)}
                aria-hidden
              />
              <div className="min-w-0">
                <p className="m-0 text-[12.5px] font-semibold text-(--color-ink)">
                  {entry.title}
                </p>
                <p className="m-0 mt-0.5 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
                  {entry.detail}
                </p>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
