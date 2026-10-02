'use client'

import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import {
  joinNames,
  sameIds,
  type FlowRoleOption,
  type RoleRuleDraft,
} from '@/features/configuracion/lib/flow-role-rules'

/**
 * Edita una regla: asesores sí/no y roles adicionales. El borrador es local y
 * nada se escribe hasta «Guardar»; los avisos de «sólo dueño y admin» se
 * recalculan con cada cambio, ANTES de guardar.
 *
 * **Quién se ofrece**: en vehículos, sólo roles no-sistema (dueño y admin ya
 * pueden siempre; el asesor es su casilla). En repuestos (§4.3) no hay enum ni
 * exención: `includeSystemRoles` los ofrece a todos y `advisorLabel` se omite
 * (sin casilla de asesor). Un rol que quien edita no domina aparece
 * deshabilitado, con el motivo — si ya estaba concedido sigue marcado: no se
 * puede quitar, y al guardar viaja igual para no perderlo (la RPC reemplaza
 * el conjunto completo).
 */
export function RoleRuleEditor({
  idPrefix,
  initial,
  roles,
  busy,
  advisorLabel,
  includeSystemRoles = false,
  legend = 'Roles adicionales',
  hint,
  warnings,
  saveLabel,
  onSave,
  onCancel,
}: {
  idPrefix: string
  initial: RoleRuleDraft
  roles: readonly FlowRoleOption[]
  busy: boolean
  /** Sin etiqueta no hay casilla de asesor (repuestos no tiene enum). */
  advisorLabel?: string
  /** Ofrece también dueño, admin y asesor (repuestos: cualquier rol sirve, §4.3). */
  includeSystemRoles?: boolean
  legend?: string
  hint?: string
  warnings: (draft: RoleRuleDraft) => string[]
  saveLabel: string
  onSave: (draft: RoleRuleDraft) => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState<RoleRuleDraft>(initial)
  const offered = includeSystemRoles ? roles : roles.filter((r) => !r.isSystem)
  const dirty =
    draft.advisor !== initial.advisor ||
    !sameIds(draft.roleIds, initial.roleIds)
  const alerts = dirty ? warnings(draft) : []

  function toggleRole(id: string, on: boolean) {
    setDraft((d) => ({
      ...d,
      roleIds: on ? [...d.roleIds, id] : d.roleIds.filter((r) => r !== id),
    }))
  }

  return (
    <div className="grid gap-2 rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-3">
      {hint && (
        <p className="m-0 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
          {hint}
        </p>
      )}

      {advisorLabel && (
        <label
          htmlFor={`${idPrefix}-advisor`}
          className="flex min-h-[44px] items-center gap-2.5 text-[13px] text-(--color-ink)"
        >
          <input
            id={`${idPrefix}-advisor`}
            type="checkbox"
            checked={draft.advisor}
            disabled={busy}
            onChange={(e) =>
              setDraft((d) => ({ ...d, advisor: e.target.checked }))
            }
          />
          {advisorLabel}
        </label>
      )}

      <fieldset className="m-0 grid gap-1 border-0 p-0">
        <legend className="mb-1 p-0 text-[11px] font-semibold tracking-[0.07em] text-(--color-ink-faint) uppercase">
          {legend}
        </legend>
        {offered.length === 0 && (
          <p className="m-0 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
            Todavía no hay roles adicionales creados. Se crean en{' '}
            <Link href="/configuracion/roles" className="underline">
              Configuración → Roles
            </Link>
            .
          </p>
        )}
        {offered.map((role) => {
          const checked = draft.roleIds.includes(role.id)
          const locked = !role.isDominated
          return (
            <label
              key={role.id}
              htmlFor={`${idPrefix}-role-${role.id}`}
              className="flex min-h-[44px] items-start gap-2.5 py-1.5 text-[13px] text-(--color-ink)"
            >
              <input
                id={`${idPrefix}-role-${role.id}`}
                type="checkbox"
                className="mt-0.5"
                checked={checked}
                disabled={busy || locked}
                onChange={(e) => toggleRole(role.id, e.target.checked)}
              />
              <span className={locked ? 'opacity-75' : ''}>
                {role.name}
                {locked && (
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-(--color-ink-faint)">
                    {checked ? 'No podés quitarlo' : 'No podés darlo'}: tiene
                    permisos que vos no tenés
                    {role.missingPermissions.length > 0
                      ? ` (${joinNames(role.missingPermissions)})`
                      : ''}
                    .
                  </span>
                )}
              </span>
            </label>
          )
        })}
        {!includeSystemRoles && (
          <p className="m-0 mt-1 text-[11px] leading-relaxed text-(--color-ink-faint)">
            Dueño, admin y asesor son roles de sistema: no se ofrecen como
            adicionales (dueño y admin ya pueden siempre; el asesor es la
            casilla de arriba).
          </p>
        )}
      </fieldset>

      {alerts.length > 0 && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-(--color-rust-ink)/30 bg-(--color-rust-soft) px-3 py-2"
        >
          <TriangleAlert
            size={14}
            className="mt-0.5 flex-none text-(--color-rust-ink)"
          />
          <div className="grid gap-1 text-[12px] leading-relaxed text-(--color-rust-ink)">
            {alerts.map((a) => (
              <p key={a} className="m-0">
                {a}
              </p>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={busy}
          onClick={onCancel}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="btn btn-copper btn-sm"
          disabled={busy || !dirty}
          onClick={() => onSave(draft)}
        >
          {saveLabel}
        </button>
      </div>
    </div>
  )
}
