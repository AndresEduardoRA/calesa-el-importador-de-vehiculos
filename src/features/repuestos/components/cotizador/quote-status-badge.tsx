import type { QuoteStatus } from '../../types'

/**
 * El estado de una cotización. Lo cerrado bien (aceptada) va en verde; el borrador, el
 * estado por defecto, va sin color (si todo es verde, el verde no dice nada); una
 * descartada va en rojo.
 */
export function QuoteStatusBadge({ status }: { status: QuoteStatus }) {
  if (status === 'accepted') {
    return <span className="badge badge-pine">Aceptada</span>
  }
  if (status === 'cancelled') {
    return <span className="badge badge-rust">Descartada</span>
  }
  return <span className="badge">Borrador</span>
}
