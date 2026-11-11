import { fmtBob, fmtUsd } from '@/lib/utils'
import { describeExchangeModes } from '@/features/cotizaciones/lib/quote-client-preview'
import { EXCHANGE_MODES_BY_SOURCE } from '@/features/configuracion/lib/quote-settings'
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
  // China tiene lectura válida en los cuatro modos. `EXCHANGE_MODES_BY_SOURCE`
  // es la misma fuente que arma el segmentado real (`quote-config-header.tsx`),
  // así que esta lista y los botones de arriba nunca pueden mostrar conjuntos
  // distintos — hoy es un no-op para los dos orígenes (ambos ofrecen los
  // cuatro), pero se deja explícito por si algún día alguno vuelve a tener
  // menos.
  const validModes = new Set<ExchangeMode>(EXCHANGE_MODES_BY_SOURCE[source])

  return (
    <div className="space-y-2 rounded-lg border border-(--color-line) px-2.5 py-2 text-[11.5px] leading-relaxed">
      {source === 'china' && (
        <p className="text-(--color-ink-soft)">
          <span className="font-semibold">
            China: oficial y paralelo son números distintos.
          </span>{' '}
          El motor arma primero el total en bolivianos y recién después lo
          divide por el paralelo (así sale <em>Paralelo</em> acá abajo), pero el
          total <em>Oficial</em> no es el mismo número relabeleado: es la suma
          de los ocho componentes en dólares del cálculo (compra, gastos de
          origen y la póliza), y difiere del paralelo justo por la póliza — es
          el único tramo que se paga al TC oficial en vez de al paralelo.
          Tampoco hay cuenta especial: es un input del motor de USA que en China
          no existe.
        </p>
      )}
      <ul className="space-y-1.5">
        {describeExchangeModes(computed)
          .filter((m) => validModes.has(m.mode))
          .map((m) => (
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

      <p
        className="rounded-lg border border-(--color-amber)/35 px-2.5 py-2 text-(--viz-status-warn)"
        style={{
          background:
            'color-mix(in oklab, var(--color-amber) 8%, var(--color-card-bg))',
        }}
      >
        {source === 'china' ? (
          <>
            <span className="font-semibold">
              Lo que NO cambia (con un OJO):
            </span>{' '}
            entre <em>Oficial</em>, <em>Paralelo</em> y <em>Ambos</em> el total
            en bolivianos es el mismo — {fmtBob(computed.computed_total_bob)}.{' '}
            <em>Unificado</em> es la excepción real, no sólo de presentación: en
            el cotizador de verdad coacciona el dólar oficial al paralelo antes
            de que llegue al motor (<code>engineOfficialDollar</code>), así que
            ESE número sí cambia frente a los otros tres para los mismos montos
            en dólares. Este sandbox no recalcula al cambiar de botón (por eso
            el de acá arriba no se mueve): es sólo una demostración de qué línea
            se muestra, no una simulación de la coacción real.
          </>
        ) : (
          <>
            <span className="font-semibold">
              Lo que NO cambia (con un OJO):
            </span>{' '}
            entre <em>Oficial</em>, <em>Paralelo</em> y <em>Ambos</em> el total
            en bolivianos que se guarda en la cotización es el mismo —{' '}
            {fmtBob(computed.computed_total_bob)}. El modo sólo decide qué línea
            en dólares se muestra; ningún motor lo mira. <em>Unificado</em> es
            la excepción: en el cotizador de verdad el dólar oficial se
            coacciona al paralelo antes de que llegue al motor (
            <code>engineOfficialDollar</code>), así que la nacionalización
            también se convierte al paralelo, el total en dólares es la suma de
            las líneas y el total en bolivianos es esa suma por el paralelo —
            mayor que el de arriba cuando el oficial es menor que el paralelo.
            Este sandbox no recalcula al cambiar de botón.
          </>
        )}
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
