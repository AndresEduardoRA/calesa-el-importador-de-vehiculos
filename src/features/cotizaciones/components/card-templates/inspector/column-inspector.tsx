import type { QuoteCardColumn } from '@/features/share/quote-card-definition'
import { Row, Section } from './content-section'
import { NodeActions } from './node-actions'

/** §4.c: etiqueta, ancho y Σ — el −/+ con compensación de la vecina
 *  (`edit-ops.ts#resizeColumn`, ya escrito y probado) se conecta acá en el
 *  commit 6. */
export function ColumnInspector({ column }: { column: QuoteCardColumn }) {
  return (
    <div className="space-y-3">
      <Section title="Columna">
        <Row label="Id" value={column.id} mono />
        <Row label="Etiqueta" value={column.label || '(sin etiqueta)'} />
        <Row label="Ancho" value={`${column.width}px`} mono />
      </Section>
      <NodeActions
        actions={['+ a la izquierda', '+ a la derecha', 'Quitar columna']}
      />
    </div>
  )
}
