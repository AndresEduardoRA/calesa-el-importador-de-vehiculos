'use client'

import { useState } from 'react'
import { Pencil, TriangleAlert } from 'lucide-react'
import type { FlowStateVM } from '@/features/configuracion/lib/flow-model'
import type {
  FlowRoleGrants,
  RoleRuleDraft,
} from '@/features/configuracion/lib/flow-role-rules'
import {
  describePartRule,
  nobodyCanMoveMessage,
  partPhaseRoleIds,
  type PhaseRuleFlow,
} from '@/features/configuracion/lib/part-role-rules'
import { RoleRuleEditor } from './role-rule-editor'

/**
 * «Quién puede mover un repuesto (o una unidad China) hasta acá» — la regla de roles de los
 * flujos «por fase»: Repuestos (B2b, docs/repuestos-y-flujos.md §4.3) y China (C1,
 * docs/flujos-por-origen.md §6.3). Reusa el editor de A7b, y es **bastante más simple que
 * `RoleRuleSection`** porque la regla lo es:
 *
 *  · Sólo por fase: las transiciones de repuestos no tienen lista propia, así
 *    que no hay «Transiciones de entrada» ni «Usar la regla de la fase».
 *  · Sin exención: dueño y admin no pueden «siempre». Repuestos se hace cumplir
 *    por clave (`parts.item.advance`); un dueño sin esa clave no mueve nada.
 *  · Sin casilla de asesor: no hay enum. Cualquier rol sirve, también los de
 *    sistema.
 *
 * **«Nadie puede mover hasta acá»** se muestra siempre que la regla guardada
 * deja la fase sin nadie (restringida a roles que ninguna persona con la clave
 * tiene), no sólo al editar: es un callejón sin salida que quedó guardado.
 *
 * El padre debe montarlo con `key={fase}`.
 */
const COPY: Record<
  PhaseRuleFlow,
  { heading: string; permission: string; config: string }
> = {
  parts: {
    heading: 'Quién puede mover un repuesto hasta acá',
    permission: 'el permiso de mover repuestos de fase',
    config: 'repuestos',
  },
  china: {
    heading: 'Quién puede mover una unidad hasta acá',
    permission: 'el permiso de mover unidades de fase',
    config: 'China',
  },
}

export function PartRoleRuleSection({
  vm,
  grants,
  canWrite,
  busy,
  onSave,
  flow = 'parts',
}: {
  /** De qué flujo es la fase: sólo cambia cómo se nombra lo que se mueve. */
  flow?: PhaseRuleFlow
  vm: FlowStateVM
  grants: FlowRoleGrants
  canWrite: boolean
  busy: boolean
  onSave: (draft: RoleRuleDraft) => void
}) {
  const [editing, setEditing] = useState(false)

  const roleIds = partPhaseRoleIds(vm.state.id, grants)

  // Cuando llega la regla guardada (refresh) el editor se cierra: lo que quedó
  // en pantalla es lo que dice la base.
  const signature = [...roleIds].sort().join(',')
  const [prevSignature, setPrevSignature] = useState(signature)
  if (signature !== prevSignature) {
    setPrevSignature(signature)
    setEditing(false)
  }

  const copy = COPY[flow]
  const stuck = nobodyCanMoveMessage({
    stateName: vm.state.name,
    roleIds,
    grants,
    flow,
  })

  return (
    <section className="border-t border-(--color-line) px-4 py-3.5">
      <h3 className="m-0 mb-2.5 text-[10.5px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
        {copy.heading}
      </h3>
      <p className="m-0 mb-3 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
        Sin roles elegidos,{' '}
        <strong className="text-(--color-ink)">
          mueve cualquiera que tenga {copy.permission}
        </strong>
        . Con roles elegidos, además hay que tener uno de ellos. Acá{' '}
        <strong className="text-(--color-ink)">no hay excepción por rol</strong>
        : dueño y admin también necesitan el permiso.
      </p>

      <div className="rounded-xl border border-(--color-line) bg-(--color-surface) p-3">
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <span className="text-[12.5px] font-semibold text-(--color-ink)">
            Regla de la fase
          </span>
          {canWrite && !editing && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditing(true)}
              className="btn btn-ghost btn-sm ml-auto"
            >
              <Pencil size={12} /> Editar
            </button>
          )}
        </div>
        <p className="m-0 text-[12px] leading-relaxed text-(--color-ink)">
          {describePartRule(roleIds, grants, flow)}
        </p>
        {stuck && (
          <p
            role="alert"
            className="m-0 mt-2 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-(--color-rust-ink)"
          >
            <TriangleAlert size={13} className="mt-0.5 flex-none" />
            {stuck}
          </p>
        )}
        {editing && (
          <div className="mt-2.5">
            <RoleRuleEditor
              idPrefix="part-phase-rule"
              initial={{ advisor: false, roleIds }}
              roles={grants.roles}
              busy={busy}
              includeSystemRoles
              legend="Roles que pueden mover"
              warnings={(draft) => {
                const message = nobodyCanMoveMessage({
                  stateName: vm.state.name,
                  roleIds: draft.roleIds,
                  grants,
                  flow,
                })
                return message ? [message] : []
              }}
              saveLabel="Guardar regla de la fase"
              onSave={onSave}
              onCancel={() => setEditing(false)}
            />
          </div>
        )}
      </div>

      {!canWrite && (
        <p className="m-0 mt-2.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
          Sólo lectura: cambiar esta regla pide el permiso de configurar el
          flujo de {copy.config}.
        </p>
      )}
    </section>
  )
}
