import { Section } from './content-section'
import { NodeActions } from './node-actions'

/** §4.c, "Nodo desconocido": qué es, por qué no se edita, y el JSON crudo —
 *  lo escribió una versión más nueva del editor, o un borrador tocado por
 *  fuera. `edit-ops.ts` conserva estas claves byte a byte en cada
 *  operación (probado); acá sólo se muestran. */
export function UnknownNodeInspector({
  kind,
  raw,
}: {
  kind: string
  raw: unknown
}) {
  return (
    <div className="space-y-3">
      <Section title={`Contenido desconocido («${kind}»)`}>
        <p className="text-xs text-(--color-ink-soft)">
          Esto lo escribió una versión más nueva del editor, o algo por fuera.
          Se conserva tal cual: no se puede editar desde acá.
        </p>
        <pre className="mt-2 overflow-x-auto rounded bg-(--color-surface-2) p-2 text-[11px]">
          {JSON.stringify(raw, null, 2)}
        </pre>
      </Section>
      <NodeActions actions={['Quitar']} />
    </div>
  )
}
