import { fmtBob, fmtUsd } from '@/lib/utils'
import { describeExchangeModes } from '@/features/cotizaciones/lib/quote-client-preview'
import type { QuoteComputed } from '@/features/cotizaciones/usa/types'
import type { ExchangeMode } from '@/features/cotizaciones/types'

/**
 * Qué hace cada modo de tipo de cambio y qué hace la cuenta especial, al lado
 * de los controles que los accionan — que es donde el lector los está tocando.
 *
 * Todos los montos salen del mismo `computed` que ya alimenta la vista previa
 * y el panel "Totales": no hay una segunda corrida del motor ni un número
 * escrito a mano. Por eso el bloque de cuenta especial funciona como
 * demostración: al accionar el interruptor, `computeQuote` corre de nuevo con
 * el input real y estos números se mueven (o no) solos.
 */
export function FormulaExchangeLegend({
  source,
  computed,
  exchangeMode,
  specialAccountEnabled,
}: {
  source: 'usa' | 'china'
  computed: QuoteComputed
  exchangeMode: ExchangeMode
  specialAccountEnabled?: boolean
}) {
  return (
    <div className="space-y-2 rounded-lg border border-(--color-line) px-2.5 py-2 text-[11.5px] leading-relaxed">
      {source === 'china' ? (
        <p className="text-(--color-ink-soft)">
          <span className="font-semibold">
            En China no hay selector de tipo de cambio, y no es un olvido.
          </span>{' '}
          El motor arma primero el total en bolivianos y recién después lo
          divide por el paralelo, así que el total oficial y el paralelo son
          literalmente el mismo número ({fmtUsd(computed.computed_total_usd)}):
          no existe una línea «oficial» distinta que mostrar. La vista previa
          queda fija en Unificado, igual que el cotizador real esconde su propio
          selector para China. Los dos tipos de cambio sí actúan por debajo — se
          ven en el panel «Totales», en las dos patas del total en bolivianos.
          Tampoco hay cuenta especial: es un input del motor de USA que en China
          no existe.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {describeExchangeModes(computed).map((m) => (
            <li
              key={m.mode}
              className={
                m.mode === exchangeMode
                  ? 'rounded-[5px] px-1.5 py-1'
                  : 'px-1.5 py-1'
              }
              style={
                m.mode === exchangeMode
                  ? {
                      background:
                        'color-mix(in oklab, var(--color-pine) 10%, var(--color-card-bg))',
                    }
                  : undefined
              }
            >
              <span className="font-semibold">{m.label}</span>{' '}
              <span className="text-(--color-ink-soft)">{m.shows}</span>
              {m.note != null && (
                <span className="text-(--color-ink-faint)"> {m.note}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      <p
        className="rounded-lg border border-(--color-amber)/35 px-2.5 py-2 text-(--viz-status-warn)"
        style={{
          background:
            'color-mix(in oklab, var(--color-amber) 8%, var(--color-card-bg))',
        }}
      >
        <span className="font-semibold">Lo que NO cambia:</span> el total en
        bolivianos que se guarda en la cotización es el mismo en los cuatro
        modos — {fmtBob(computed.computed_total_bob)}. El modo sólo decide qué
        línea en dólares se muestra en pantalla; ningún motor lo mira, y cambiar
        de modo no recalcula nada.
      </p>

      {specialAccountEnabled != null && (
        <p className="text-(--color-ink-soft)">
          <span className="font-semibold">
            Cuenta especial: {specialAccountEnabled ? 'encendida' : 'apagada'}.
          </span>{' '}
          {specialAccountEnabled
            ? 'Hace dos cosas a la vez: suma a los costos del lado de Estados Unidos (que van al paralelo) y entra a la base de la comisión por giro, junto con el remate y los fees.'
            : 'Apagada no entra a ningún número.'}{' '}
          Comisión por giro de este ejemplo:{' '}
          {fmtUsd(computed.computed_transfer_usa)}. CIF:{' '}
          {fmtUsd(computed.computed_cif)}. Encendela y apagala: la comisión por
          giro se mueve, el CIF no. La cuenta especial nunca entra al CIF, ni a
          los impuestos, ni a la póliza, ni a la garantía.
        </p>
      )}
    </div>
  )
}
