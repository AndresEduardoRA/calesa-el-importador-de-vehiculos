'use client'

import { useRouter } from 'next/navigation'
import { MONTH_PARAM } from '../lib/month-param'
import { cn } from '@/lib/utils'

export interface PeriodOption {
  /** `'YYYY-MM'`. */
  month: string
  /** El nombre del mes, siempre visible: `'agosto'`. */
  name: string
  /** El estado del período: `'cerrado'` / `'en curso'`. Se oculta en móvil. */
  state: string
}

/**
 * Las dos pestañas de período del mockup: el mes anterior (cerrado) y el mes en
 * curso.
 *
 * **Navega con `router.push` y no con `useUrlState`.** Ese hook usa
 * `shallow: true` porque su contenido ya está en el cliente; acá cambiar de mes
 * cambia lo que hay que **consultar**, así que la navegación tiene que llegar
 * al servidor — el mismo motivo por el que los filtros de los listados usan
 * `shallow: false`. `push` y no `replace` para que Back vuelva al mes anterior.
 *
 * El mes en curso se escribe como URL limpia (sin `?mes=`): es el default, y
 * así el enlace del nav y el de la pestaña son el mismo.
 */
export function PeriodTabs({
  options,
  current,
  currentMonth,
}: {
  options: PeriodOption[]
  /** El mes que se está mostrando. */
  current: string
  /** El mes en curso: el que se escribe como URL sin param. */
  currentMonth: string
}) {
  const router = useRouter()

  return (
    <div
      role="tablist"
      aria-label="Período"
      className="flex shrink-0 gap-1 rounded-full border border-(--color-line) bg-(--color-surface) p-1"
    >
      {options.map((option) => {
        const active = option.month === current
        return (
          <button
            key={option.month}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() =>
              router.push(
                option.month === currentMonth
                  ? '/finanzas'
                  : `/finanzas?${MONTH_PARAM}=${option.month}`,
              )
            }
            className={cn(
              'rounded-full px-4 py-1.5 text-[0.8125rem] font-medium transition-colors',
              active
                ? 'bg-(--color-copper) text-(--color-white)'
                : 'text-(--color-ink-faint) hover:text-(--color-ink)',
            )}
          >
            {option.name}
            {/* El sufijo se oculta bajo 640px: con "septiembre · en curso" y
                "agosto · cerrado" las dos píldoras suman ~317px y a 380px de
                viewport no entran, y el contenedor es `shrink-0`, así que
                empujarían scroll horizontal. El nombre solo alcanza porque el
                período completo ya está escrito arriba del titular. */}
            <span className="hidden sm:inline"> · {option.state}</span>
          </button>
        )
      })}
    </div>
  )
}
