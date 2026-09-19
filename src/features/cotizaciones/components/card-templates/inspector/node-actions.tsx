import { Section } from './content-section'

/**
 * Las acciones de la columna «Acciones» de §4.c — todavía no escriben: la
 * mutación se conecta en el commit que retira los ocho paneles (commit 6 de
 * §14), y arrastrar/escribir llegan en los commits 8 y 9. Se listan acá para
 * que quede A LA VISTA que cada función de los paneles tiene su lugar en el
 * inspector, aunque todavía esté pendiente — el criterio del commit 5.
 */
export function NodeActions({
  actions,
  pendingCommit = 6,
}: {
  actions: string[]
  pendingCommit?: number
}) {
  if (actions.length === 0) {
    return null
  }
  return (
    <Section title="Acciones">
      <div className="flex flex-wrap gap-1.5">
        {actions.map((action) => (
          <span
            key={action}
            className="badge cursor-not-allowed opacity-60"
            title={`Pendiente: se conecta en el commit ${pendingCommit}`}
          >
            {action}
          </span>
        ))}
      </div>
      <p className="text-[11px] text-(--color-ink-faint)">
        Pendiente — se conecta en el commit {pendingCommit}.
      </p>
    </Section>
  )
}
