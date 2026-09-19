import { Row, Section } from './content-section'

/** "Avanzado" (§4.c): hechos derivados que no son ni contenido ni color —
 *  qué columnas ocupa una celda, qué rol tiene, cuántas otras lo comparten. */
export function AdvancedSection({
  facts,
}: {
  facts: { label: string; value: string }[]
}) {
  if (facts.length === 0) {
    return null
  }
  return (
    <Section title="Avanzado">
      {facts.map((f) => (
        <Row key={f.label} label={f.label} value={f.value} mono />
      ))}
    </Section>
  )
}
