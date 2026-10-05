'use client'

import { Check, Info, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type {
  FlowCell,
  FlowSource,
  MoveCell,
  RoleFlowRow,
  RoleFlowsDescription,
} from '@/features/configuracion/lib/role-flows'

/**
 * El bloque «Flujos» del detalle de un rol (docs/flujos-por-origen.md §6.4):
 * por flujo, si el rol puede **ver**, **configurar** y **mover**, y de dónde
 * sale cada respuesta —la clave (con salto a su fila de la matriz), el rol de
 * sistema o las concesiones de la fase—. Debajo, la tabla «Logística» (H11):
 * si entra a la sección y con qué alcance, y qué ve y edita de transporte,
 * embarques y declaraciones. Sólo presentación: el cálculo es
 * `describeRoleInFlows`.
 */
export function RoleFlowsBlock({
  description,
  roleName,
  hasUnsavedChanges,
  onJumpToPermission,
}: {
  description: RoleFlowsDescription
  roleName: string
  /** La matriz tiene interruptores sin guardar: el bloque sigue mostrando lo guardado. */
  hasUnsavedChanges: boolean
  onJumpToPermission: (permissionKey: string) => void
}) {
  return (
    <section aria-label="Flujos" className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Flujos</h3>
        <p className="mt-0.5 text-xs text-(--color-ink-soft)">
          Qué puede y qué no «{roleName}» en cada flujo, y de dónde sale.
          {description.additive &&
            ' Es un rol aditivo: suma a lo que la persona ya tenga por su rol de sistema, y acá se ve sólo lo que aporta este rol.'}
          {hasUnsavedChanges &&
            ' Refleja lo guardado, no los cambios sin guardar.'}
        </p>
      </div>

      <div className="space-y-3">
        {description.rows.map((row) => (
          <FlowRowView
            key={row.flow}
            row={row}
            onJumpToPermission={onJumpToPermission}
          />
        ))}
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-semibold tracking-wide text-(--color-ink-soft) uppercase">
          Logística
        </h4>
        <div className="space-y-3">
          {description.logistics.map((row) => (
            <div
              key={row.key}
              className="rounded border border-(--color-line) bg-(--color-surface) p-3"
              data-logistics={row.key}
            >
              <p className="mb-2 text-sm font-medium">{row.label}</p>
              <div className="grid gap-3 md:grid-cols-2">
                <CellView
                  title={row.titles[0]}
                  cell={row.view}
                  onJumpToPermission={onJumpToPermission}
                />
                <CellView
                  title={row.titles[1]}
                  cell={row.write}
                  onJumpToPermission={onJumpToPermission}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {description.notes.length > 0 && (
        <ul className="space-y-1">
          {description.notes.map((note) => (
            <li
              key={note}
              className="flex items-start gap-2 text-xs text-(--color-ink-soft)"
            >
              <Info size={12} className="mt-0.5 shrink-0" />
              {note}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function FlowRowView({
  row,
  onJumpToPermission,
}: {
  row: RoleFlowRow
  onJumpToPermission: (permissionKey: string) => void
}) {
  return (
    <div
      className="rounded border border-(--color-line) bg-(--color-surface) p-3"
      data-flow={row.flow}
    >
      <p className="mb-2 text-sm font-medium">{row.label}</p>
      <div className="grid gap-3 md:grid-cols-3">
        <CellView
          title="Ver"
          cell={row.view}
          onJumpToPermission={onJumpToPermission}
        />
        <CellView
          title="Configurar"
          cell={row.configure}
          onJumpToPermission={onJumpToPermission}
        />
        <CellView
          title="Mover"
          cell={row.move}
          onJumpToPermission={onJumpToPermission}
        >
          <MoveDetail cell={row.move} />
        </CellView>
      </div>
    </div>
  )
}

function CellView({
  title,
  cell,
  onJumpToPermission,
  children,
}: {
  title: string
  cell: FlowCell
  onJumpToPermission: (permissionKey: string) => void
  children?: React.ReactNode
}) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="kicker">{title}</p>
      <p
        className={cn(
          'flex items-start gap-1.5 text-sm',
          cell.granted ? 'font-medium' : 'text-(--color-ink-faint)',
        )}
      >
        {cell.granted ? (
          <Check
            size={14}
            className="mt-0.5 shrink-0 text-(--color-pine-ink)"
            aria-hidden
          />
        ) : (
          <Minus size={14} className="mt-0.5 shrink-0" aria-hidden />
        )}
        <span>{cell.label}</span>
      </p>
      <SourceText
        source={cell.source}
        onJumpToPermission={onJumpToPermission}
      />
      {children}
    </div>
  )
}

function SourceText({
  source,
  onJumpToPermission,
}: {
  source: FlowSource
  onJumpToPermission: (permissionKey: string) => void
}) {
  if (source.kind === 'none') {
    return null
  }
  if (source.kind === 'key') {
    return (
      <p className="text-xs text-(--color-ink-soft)">
        Por la clave{' '}
        <button
          type="button"
          onClick={() => onJumpToPermission(source.key)}
          title="Ver en la matriz"
          className="underline decoration-dotted underline-offset-2 hover:text-(--color-ink)"
        >
          «{source.name}»
        </button>
      </p>
    )
  }
  return <p className="text-xs text-(--color-ink-soft)">{source.text}</p>
}

/** Las fases a las que llega y a las que no, con el motivo de cada una. */
function MoveDetail({ cell }: { cell: MoveCell }) {
  if (cell.phases.length === 0) {
    return null
  }
  const reached = cell.phases.filter((p) => p.reachable)
  const blocked = cell.phases.filter((p) => !p.reachable)

  return (
    <details className="text-xs">
      <summary className="cursor-pointer list-none text-(--color-ink-faint) hover:text-(--color-ink-soft)">
        Ver fase por fase
      </summary>
      <div className="mt-2 space-y-2">
        {reached.length > 0 && (
          <PhaseList title={`Llega a (${reached.length})`} phases={reached} />
        )}
        {blocked.length > 0 && (
          <PhaseList
            title={`No llega a (${blocked.length})`}
            phases={blocked}
          />
        )}
      </div>
    </details>
  )
}

function PhaseList({
  title,
  phases,
}: {
  title: string
  phases: MoveCell['phases']
}) {
  return (
    <div>
      <p className="font-medium text-(--color-ink-soft)">{title}</p>
      <ul className="mt-1 space-y-1">
        {phases.map((p) => (
          <li key={p.id} className="text-(--color-ink-soft)">
            <span className="font-medium text-(--color-ink)">{p.name}</span>
            {' — '}
            {p.reason}
          </li>
        ))}
      </ul>
    </div>
  )
}
