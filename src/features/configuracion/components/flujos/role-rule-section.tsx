'use client'

import { useState } from 'react'
import { Lock, Pencil, Undo2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { FlowStateVM } from '@/features/configuracion/lib/flow-model'
import {
  joinNames,
  ownerAdminOnlyWarnings,
  phaseEntries,
  phaseGovernance,
  phaseRule,
  transitionRule,
  type FlowRoleGrants,
  type RoleRuleDraft,
} from '@/features/configuracion/lib/flow-role-rules'
import { RoleRuleEditor } from './role-rule-editor'
import { RuleSummary } from './rule-summary'

type Incoming = FlowStateVM['incoming'][number]

/**
 * «Quién puede mover un vehículo hasta acá» — la regla efectiva de cada
 * entrada a la fase, y su edición (A7, docs/repuestos-y-flujos.md §4.2).
 *
 * Es de lectura, no de reimplementación: la regla la decide
 * `change_vehicle_state()`. Acá se muestra cuál manda en cada transición (su
 * lista propia o la de la fase), qué roles adicionales tiene concedidos, y se
 * dice siempre que dueño y admin pueden. La casilla vieja «Los asesores
 * también pueden» de la fase no tenía efecto en las transiciones con lista
 * propia —que son todas las sembradas—; ahora dice cuántas entradas gobierna,
 * cuántas tienen lista propia (y no la miran) y dónde se editan esas.
 *
 * El padre debe montarlo con `key={fase}`: el editor abierto no se arrastra
 * de una fase a otra.
 */
export function RoleRuleSection({
  vm,
  grants,
  canWrite,
  busy,
  onSavePhase,
  onSaveTransition,
  onRevertTransition,
}: {
  vm: FlowStateVM
  grants: FlowRoleGrants
  canWrite: boolean
  busy: boolean
  onSavePhase: (draft: RoleRuleDraft) => void
  onSaveTransition: (incoming: Incoming, draft: RoleRuleDraft) => void
  onRevertTransition: (incoming: Incoming) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)

  const entries = phaseEntries(vm, grants)
  const { followers, own } = phaseGovernance(entries)
  const phase = phaseRule(vm.state, grants)

  // Cuando llega la regla guardada (refresh), el editor se cierra: lo que
  // quedó en pantalla es lo que dice la base.
  const signature = JSON.stringify(entries.map((e) => [e.key, e.rule]))
  const [prevSignature, setPrevSignature] = useState(signature)
  if (signature !== prevSignature) {
    setPrevSignature(signature)
    setEditing(null)
  }

  const roleById = new Map(grants.roles.map((r) => [r.id, r]))

  return (
    <section className="border-t border-(--color-line) px-4 py-3.5">
      <h3 className="m-0 mb-2.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
        Quién puede mover un vehículo hasta acá
      </h3>
      <p className="m-0 mb-3 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
        <strong className="text-(--color-ink)">
          Dueño y admin siempre pueden
        </strong>
        , en cualquier transición y con cualquier lista: una lista «sólo dueño»
        no deja afuera al admin. Para los demás manda, en cada entrada,{' '}
        <strong className="text-(--color-ink)">
          la lista propia de la transición si la tiene
        </strong>{' '}
        y, si no, la regla de la fase.
      </p>

      <div className="mb-3 rounded-xl border border-(--color-line) bg-(--color-surface) p-3">
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <span className="text-[12.5px] font-semibold text-(--color-ink)">
            Regla de la fase
          </span>
          {canWrite && editing !== 'phase' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditing('phase')}
              className="btn btn-ghost btn-sm ml-auto"
            >
              <Pencil size={12} /> Editar
            </button>
          )}
        </div>
        <RuleSummary rule={phase} roles={grants.roles} />
        <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
          {followers.length > 0 ? (
            <>
              Hoy manda en{' '}
              <strong className="text-(--color-ink)">
                {followers.length}{' '}
                {followers.length === 1 ? 'entrada' : 'entradas'}
              </strong>
              : {joinNames(followers.map((e) => `«${e.label}»`))}.
              {own.length > 0 &&
                ` ${own.length === 1 ? 'La otra tiene' : `Las otras ${own.length} tienen`} lista propia y esta regla no ${own.length === 1 ? 'le aplica' : 'les aplica'}.`}
            </>
          ) : entries.length > 0 ? (
            <>
              Hoy no manda en ninguna entrada:{' '}
              <strong className="text-(--color-ink)">
                {entries.length === 1
                  ? 'la única transición de entrada tiene'
                  : `las ${entries.length} transiciones de entrada tienen`}{' '}
                lista propia
              </strong>{' '}
              y esta regla no{' '}
              {entries.length === 1 ? 'le aplica' : 'les aplica'}. Cambiarla no
              afecta a nadie hasta que alguna vuelva a «usar la regla de la
              fase».
            </>
          ) : (
            <>
              Esta fase no tiene entradas: no se llega a ella desde ningún lado.
            </>
          )}
          {own.length > 0 &&
            ' Para cambiar quién mueve en las que tienen lista propia, editá cada una en «Transiciones de entrada», más abajo.'}
        </p>
        {editing === 'phase' && (
          <div className="mt-2.5">
            <RoleRuleEditor
              idPrefix="phase-rule"
              initial={{ advisor: phase.advisor, roleIds: phase.roleIds }}
              roles={grants.roles}
              busy={busy}
              advisorLabel="Los asesores pueden (en las entradas que usan la regla de la fase)"
              warnings={(draft) =>
                ownerAdminOnlyWarnings({
                  vm,
                  grants,
                  scope: { kind: 'phase' },
                  draft,
                })
              }
              {...(own.length > 0
                ? {
                    hint: `${own.length === 1 ? 'Una transición de entrada tiene' : `${own.length} transiciones de entrada tienen`} lista propia y esta regla no ${own.length === 1 ? 'le aplica' : 'les aplica'}: se editan una por una, más abajo.`,
                  }
                : {})}
              saveLabel="Guardar regla de la fase"
              onSave={onSavePhase}
              onCancel={() => setEditing(null)}
            />
          </div>
        )}
      </div>

      {vm.incoming.length > 0 && (
        <p className="m-0 mb-2 text-[11px] font-semibold tracking-[0.07em] text-(--color-ink-faint) uppercase">
          Transiciones de entrada ({vm.incoming.length})
        </p>
      )}
      <div className="grid gap-2">
        {vm.incoming.map((incoming) => {
          const rule = transitionRule(vm.state, incoming, grants)
          const isEditing = editing === incoming.transitionId
          const undominated = rule.roleIds
            .map((id) => roleById.get(id))
            .filter((r) => r != null && !r.isDominated)
          const canRevert = rule.source === 'own'
          return (
            <div
              key={incoming.transitionId}
              className="rounded-xl border border-(--color-line) bg-(--color-surface) p-3"
            >
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <span
                  className="h-1.5 w-1.5 flex-none rounded-full"
                  style={{ background: incoming.state.color }}
                />
                <span className="min-w-0 flex-1 text-[12.5px] font-semibold text-(--color-ink)">
                  Desde {incoming.state.name}
                </span>
                <span
                  className={cn(
                    'badge !text-[10.5px]',
                    rule.source === 'own' ? 'badge-copper' : '',
                  )}
                >
                  {rule.source === 'own' ? 'Lista propia' : 'Regla de la fase'}
                </span>
              </div>
              <RuleSummary rule={rule} roles={grants.roles} />
              <p className="m-0 mt-1.5 text-[11px] leading-relaxed text-(--color-ink-faint)">
                {rule.source === 'own'
                  ? 'Manda la lista propia de esta transición; la regla de la fase no la afecta.'
                  : 'Manda la regla de la fase: esta transición no tiene lista propia.'}
              </p>

              {canWrite && !isEditing && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setEditing(incoming.transitionId)}
                    className="btn btn-ghost btn-sm"
                    aria-label={`Editar la regla de la transición desde ${incoming.state.name}`}
                  >
                    <Pencil size={12} /> Editar
                  </button>
                  {canRevert && (
                    <button
                      type="button"
                      disabled={busy || undominated.length > 0}
                      onClick={() => onRevertTransition(incoming)}
                      className="btn btn-ghost btn-sm"
                    >
                      <Undo2 size={12} /> Usar la regla de la fase
                    </button>
                  )}
                </div>
              )}
              {canWrite &&
                !isEditing &&
                canRevert &&
                undominated.length > 0 && (
                  <p className="m-0 mt-1.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-(--color-ink-faint)">
                    <Lock size={11} className="mt-0.5 flex-none" />
                    No se puede volver a la regla de la fase: quitaría a{' '}
                    {joinNames(undominated.map((r) => `«${r?.name}»`))}, que
                    tiene permisos que vos no tenés.
                  </p>
                )}

              {isEditing && (
                <div className="mt-2.5">
                  <RoleRuleEditor
                    idPrefix={`tr-${incoming.transitionId}`}
                    initial={{ advisor: rule.advisor, roleIds: rule.roleIds }}
                    roles={grants.roles}
                    busy={busy}
                    advisorLabel="Los asesores pueden"
                    {...(rule.source === 'phase'
                      ? {
                          hint: 'Hoy esta transición sigue la regla de la fase. Al guardar pasa a tener su propia lista y deja de seguirla.',
                        }
                      : {})}
                    warnings={(draft) =>
                      ownerAdminOnlyWarnings({
                        vm,
                        grants,
                        scope: {
                          kind: 'transition',
                          transitionId: incoming.transitionId,
                        },
                        draft,
                      })
                    }
                    saveLabel="Guardar regla de la transición"
                    onSave={(draft) => onSaveTransition(incoming, draft)}
                    onCancel={() => setEditing(null)}
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>
      {!canWrite && (
        <p className="m-0 mt-2.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
          Sólo lectura: cambiar estas reglas pide el permiso de configurar el
          flujo.
        </p>
      )}
    </section>
  )
}
