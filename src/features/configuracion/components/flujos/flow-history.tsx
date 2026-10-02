import { ArrowRight, Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { relativeTime } from '@/lib/dates'
import {
  ACTION_LABEL,
  ACTION_TONE,
  type ActionTone,
} from '@/features/actividad/lib/action-labels'
import { changedKeys } from '@/features/actividad/lib/audit-summary'
import { fieldLabel } from '@/features/actividad/lib/field-labels'
import {
  baseRoleListText,
  describeRuleAudit,
} from '@/features/configuracion/lib/flow-role-rules'
import type { FlujosAuditRow } from '@/features/configuracion/queries/flujos-audit'
import type { LogAction } from '@/types/database'

const TONE_CLASS: Record<ActionTone, string> = {
  create: 'bg-(--color-pine-soft) text-(--color-pine-ink)',
  update: 'bg-(--color-copper-soft) text-(--color-copper-ink)',
  delete: 'bg-(--color-rust-soft) text-(--color-rust-ink)',
  warn: 'bg-(--color-rust-soft) text-(--color-rust-ink)',
}

function iconFor(action: LogAction) {
  if (action.endsWith('_created')) {
    return Plus
  }
  if (action.endsWith('_deleted')) {
    return Trash2
  }
  if (action.startsWith('state_requirement')) {
    return Lock
  }
  return Pencil
}

/** El `name` que las RPC ponen en el jsonb para que la fila se lea sola. */
function subjectOf(row: FlujosAuditRow): string | null {
  const data = row.new_data ?? row.old_data
  const name = data?.name
  return typeof name === 'string' ? name : null
}

function valueText(v: unknown, key?: string): string {
  if (v === null || v === undefined || v === '') {
    return '—'
  }
  if (typeof v === 'boolean') {
    return v ? 'sí' : 'no'
  }
  // Listas de roles (`allowed_roles`, `extra_roles`): `String([])` daría una
  // píldora vacía y `String(['a','b'])` las pegaría sin espacio.
  if (Array.isArray(v)) {
    if (v.length === 0) {
      return '—'
    }
    // `allowed_roles` guarda las claves del enum (owner, admin, advisor): en
    // pantalla van con su nombre. `extra_roles` ya trae nombres de rol.
    return key === 'allowed_roles'
      ? baseRoleListText(v)
      : v.map(String).join(', ')
  }
  return String(v)
}

/**
 * Vista «Historial de cambios» (§B.9).
 *
 * **Se lee sin ningún join.** Cada acción guarda en su jsonb los nombres además
 * de los uuids —lo hacen a propósito las RPC de G1 y G2—, así que una fila de
 * transición dice «Grúa a patio USA → Arribado a puerto Chile» y no dos uuids,
 * y lo sigue diciendo aunque después se renombre o se borre la fase. Resolver
 * el nombre al mostrarlo daría el nombre de HOY para un evento de ayer, que es
 * justamente lo que un historial no debe hacer.
 *
 * El diff campo por campo sale de `changedKeys()`, que exige que la acción
 * termine en `_updated` y que estén los dos jsonb: es la razón por la que el
 * enum usa `_updated` para renombrar y no un `_renamed` propio.
 */
export function FlowHistory({ rows }: { rows: FlujosAuditRow[] }) {
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-(--color-line-strong) px-5 py-10 text-center">
        <p className="m-0 text-[13.5px] font-medium text-(--color-ink)">
          Todavía no hay cambios registrados
        </p>
        <p className="m-0 mt-1 text-[12.5px] text-(--color-ink-faint)">
          Acá va a quedar quién cambió qué en el flujo: renombres, reordenes,
          transiciones y requisitos documentales.
        </p>
      </div>
    )
  }

  return (
    <div className="flex max-w-[880px] flex-col gap-2.5">
      {rows.map((row) => {
        const Icon = iconFor(row.action)
        const subject = subjectOf(row)
        // Las filas de la regla de roles (A7) se leen como frases, con el rol
        // y la transición por nombre; el diff campo por campo queda para el resto.
        const sentences = describeRuleAudit(row)
        const changed = sentences.length > 0 ? [] : changedKeys(row)

        return (
          <article
            key={row.id}
            className="rounded-2xl border border-(--color-line) bg-(--color-surface) px-4 py-3.5"
          >
            <div className="mb-2 flex flex-wrap items-center gap-2.5">
              <span
                className={cn(
                  'flex h-6 w-6 flex-none items-center justify-center rounded-lg',
                  TONE_CLASS[ACTION_TONE[row.action]],
                )}
              >
                <Icon size={13} />
              </span>
              <span className="min-w-[120px] flex-1 text-[13.5px] font-semibold text-(--color-ink)">
                {ACTION_LABEL[row.action]}
                {subject && (
                  <span className="font-normal text-(--color-ink-soft)">
                    {' · '}
                    {subject}
                  </span>
                )}
              </span>
              <time
                dateTime={row.created_at}
                className="flex-none font-mono text-[11.5px] text-(--color-ink-faint)"
              >
                {relativeTime(row.created_at)}
              </time>
            </div>

            {sentences.length > 0 && (
              <ul className="m-0 mb-2.5 flex list-none flex-col gap-1 p-0">
                {sentences.map((sentence) => (
                  <li
                    key={sentence}
                    className="text-[12.5px] leading-relaxed text-(--color-ink)"
                  >
                    {sentence}
                  </li>
                ))}
              </ul>
            )}

            {changed.length > 0 && (
              <dl className="m-0 mb-2.5 flex flex-col gap-1">
                {changed.map((key) => (
                  <div key={key} className="flex flex-wrap items-center gap-2">
                    <dt className="m-0 text-[11.5px] text-(--color-ink-faint)">
                      {fieldLabel(key)}
                    </dt>
                    <dd className="m-0 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-(--color-surface-3) px-1.5 py-px font-mono text-[11.5px] text-(--color-ink-soft) line-through">
                        {valueText(row.old_data?.[key], key)}
                      </span>
                      <ArrowRight
                        size={11}
                        className="text-(--color-ink-faint)"
                      />
                      <span className="rounded-md bg-(--color-copper-soft) px-1.5 py-px font-mono text-[11.5px] font-medium text-(--color-copper-ink)">
                        {valueText(row.new_data?.[key], key)}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            <div className="flex flex-wrap items-center gap-2.5 border-t border-(--color-line) pt-2.5">
              <span className="text-[12px] text-(--color-ink-faint)">
                {row.actor?.full_name ?? 'Sistema'}
              </span>
              <span className="flex-1" />
              <span className="font-mono text-[11px] text-(--color-ink-faint)">
                {new Date(row.created_at).toLocaleString('es-BO', {
                  timeZone: 'America/La_Paz',
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
            </div>
          </article>
        )
      })}
    </div>
  )
}
