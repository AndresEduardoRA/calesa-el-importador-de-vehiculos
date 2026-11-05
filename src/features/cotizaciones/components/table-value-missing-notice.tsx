import { TriangleAlert } from 'lucide-react'

/**
 * El aviso de una cotización que nació «USA → Chile» sin guardar el valor tabla
 * (las de antes de que se guardara en `constants_snapshot.table_value_input`) y
 * que se pasa a otro tipo: sin valor tabla los impuestos salen de otra base y el
 * total no es el de una cotización cotizada desde cero. Es el mismo aviso para
 * USA y dealer: cada uno dice cuál es su base. Se va solo al cargar el valor tabla.
 *
 * Mismo aspecto que el aviso del tipo de la ficha de dealer (`dealer-type-offer`).
 */
export function TableValueMissingNotice({
  base,
}: {
  /** De dónde salen los impuestos mientras falta: «el remate» (USA) o «el precio del dealer». */
  base: 'el remate' | 'el precio del dealer'
}) {
  return (
    <div
      role="status"
      data-testid="table-value-missing-notice"
      className="flex items-start gap-2 rounded-lg border border-(--color-copper)/40 bg-(--color-copper)/5 px-3 py-2 text-sm"
    >
      <TriangleAlert
        size={14}
        className="mt-0.5 flex-none text-(--color-copper-ink)"
        aria-hidden
      />
      <span>
        Esta cotización era USA → Chile y no guardó el valor tabla: hasta que lo
        cargues, los impuestos se calculan sobre {base}.
      </span>
    </div>
  )
}
