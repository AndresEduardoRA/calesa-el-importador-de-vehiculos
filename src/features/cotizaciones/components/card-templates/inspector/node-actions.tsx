import { Section } from './content-section'

export interface NodeAction {
  label: string
  onClick: () => void
  disabled?: boolean
  title?: string
  danger?: boolean
}

/**
 * Las acciones de la columna «Acciones» de §4.c, conectadas (docs/rediseno/
 * plantillas-tarjeta-plan.md, commit 6 de §14): cada botón dispara una
 * mutación pura de `lib/card-templates/{edit-ops,columns,groups}.ts` a
 * través del hook del origen — nunca toca la definición directamente.
 */
export function NodeActions({ actions }: { actions: NodeAction[] }) {
  if (actions.length === 0) {
    return null
  }
  return (
    <Section title="Acciones">
      <div className="flex flex-wrap gap-1.5">
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            onClick={action.onClick}
            disabled={action.disabled}
            title={action.title}
            className={
              action.danger
                ? 'btn btn-ghost btn-sm h-11 text-(--color-rust-ink) disabled:opacity-40 lg:h-auto'
                : 'btn btn-ghost btn-sm h-11 disabled:opacity-40 lg:h-auto'
            }
          >
            {action.label}
          </button>
        ))}
      </div>
    </Section>
  )
}

/** Acción todavía sin conectar (§11: escribir sobre la celda es el commit 8;
 *  quitar un nodo desconocido, el commit 13) — mismo aspecto que antes, para
 *  que quede a la vista qué falta y en qué commit se conecta. */
export function PendingNodeActions({
  actions,
  pendingCommit,
}: {
  actions: string[]
  pendingCommit: number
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
