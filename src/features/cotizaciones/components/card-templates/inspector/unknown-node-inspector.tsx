import { setCellContentAt } from '@/features/cotizaciones/lib/card-templates/edit-ops'
import type { NodeAddress } from '@/features/cotizaciones/lib/card-templates/address'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import { Section } from './content-section'
import { NodeActions } from './node-actions'

/** §4.c, "Nodo desconocido": qué es, por qué no se edita, y el JSON crudo —
 *  lo escribió una versión más nueva del editor, o un borrador tocado por
 *  fuera. `edit-ops.ts` conserva estas claves byte a byte en cada
 *  operación (probado); acá sólo se muestran. «Quitar» (§10 caso 3, §13,
 *  commit 13 de §14): vacía la celda (`{ kind: 'blank' }`, como «Vaciar» en
 *  cualquier otra celda) — un camino nuevo, no algo que hubiera que migrar
 *  de los ocho paneles (que ni siquiera preservaban estas claves). Sin
 *  `edit`/`address` (viendo una versión que no es el borrador, §10 caso 6):
 *  no hay «Quitar», sólo lectura. */
export function UnknownNodeInspector({
  kind,
  raw,
  address,
  edit,
}: {
  kind: string
  raw: unknown
  address?: NodeAddress
  edit?: EditCardDefinition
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
      {edit && address && (
        <NodeActions
          actions={[
            {
              label: 'Quitar',
              danger: true,
              onClick: () =>
                edit((d) => setCellContentAt(d, address, { kind: 'blank' }), {
                  label: 'quitar contenido desconocido',
                }),
            },
          ]}
        />
      )}
    </div>
  )
}
