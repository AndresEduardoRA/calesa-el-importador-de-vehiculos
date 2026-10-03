import type { QuoteSnapshot } from '../../quote/lib/quote-snapshot'
import { QuoteReferenceTables } from './quote-reference-tables'

/**
 * La referencia de la planilla junto a la hoja. En escritorio va **al costado**, siempre
 * a la vista, como las columnas I a Q del Excel; por debajo de `lg` pasa **abajo, plegada**
 * (`<details>`), para que el teléfono no tenga que cargar con ella al lado de la hoja.
 *
 * Son dos copias del mismo contenido y CSS decide cuál se ve (`hidden lg:block` /
 * `lg:hidden`): el elemento oculto sale del árbol de accesibilidad, así que no se lee dos
 * veces. Sin JavaScript de por medio, tampoco hay un parpadeo al hidratar.
 */
export function QuoteReferenceAside({
  snapshot,
  placement,
}: {
  snapshot: QuoteSnapshot
  placement: 'side' | 'folded'
}) {
  if (placement === 'side') {
    return (
      <aside
        aria-label="Referencia de la planilla"
        data-testid="quote-reference-side"
        className="card hidden w-72 shrink-0 self-start p-4 lg:block"
      >
        <h2 className="m-0 mb-3 text-sm font-bold">
          Referencia · {snapshot.currency}
        </h2>
        <QuoteReferenceTables snapshot={snapshot} />
      </aside>
    )
  }
  return (
    <details
      data-testid="quote-reference-folded"
      className="card p-4 lg:hidden"
    >
      <summary className="cursor-pointer text-sm font-bold">
        Referencia · {snapshot.currency}
      </summary>
      <div className="mt-3">
        <QuoteReferenceTables snapshot={snapshot} />
      </div>
    </details>
  )
}
