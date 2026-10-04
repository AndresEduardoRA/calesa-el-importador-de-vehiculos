'use client'

import { Info, Lock } from 'lucide-react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { moduleLabel } from '@/features/configuracion/lib/roles-ui'
import type { PermissionCatalogEntry } from '@/features/configuracion/queries/roles'

/** Qué claves se listan: todas, las que el rol tiene o las que no tiene. */
export type PermissionFilter = 'all' | 'on' | 'off'

const FILTER_OPTIONS = [
  { value: 'all', label: 'Todas' },
  { value: 'on', label: 'Las que tiene' },
  { value: 'off', label: 'Las que no tiene' },
] as const satisfies readonly { value: PermissionFilter; label: string }[]

/**
 * El catálogo de permisos agrupado por módulo, con un interruptor por clave.
 * Solo presentación: el estado (qué está marcado, qué cambió) lo tiene el
 * padre, y el guardado es explícito.
 *
 * Tres cosas que esta pantalla tiene que dejar dichas, y por qué:
 *
 * ① **No hay botón de "crear permiso", y es una decisión.** Un permiso es un
 *    punto de enforcement escrito dentro de una política RLS o de una función:
 *    crear la clave desde acá no haría que ninguna política la consulte, y el
 *    resultado sería un interruptor que parece proteger algo y no protege
 *    nada. El catálogo llega por migración, junto con la política que lo mira.
 *
 * ② **Los permisos que uno no tiene aparecen deshabilitados, con el motivo.**
 *    La regla de dominancia (§4.5) se aplica igual en la base; descubrirla
 *    recién al recibir el error es mala experiencia. Mismo patrón
 *    `disabledReason` que `XCell` y `StateChanger`.
 *
 * ③ **Cada permiso muestra dónde se aplica** (`enforced_at`). Es lo que hace
 *    honesto al catálogo: quien marca un interruptor puede saber qué gobierna
 *    —y también cuándo una clave todavía no gobierna nada.
 */
export function PermissionMatrix({
  permissions,
  checked,
  changed,
  disabledReasonFor,
  onToggle,
  filter,
  onFilterChange,
}: {
  permissions: PermissionCatalogEntry[]
  /** Claves marcadas ahora mismo (incluye los cambios sin guardar). */
  checked: ReadonlySet<string>
  /** Claves cuyo valor difiere del guardado — se marcan visualmente. */
  changed: ReadonlySet<string>
  /** `null` ⇒ se puede tocar. Texto ⇒ el motivo por el que no. */
  disabledReasonFor: (permissionKey: string) => string | null
  onToggle: (permissionKey: string, next: boolean) => void
  filter: PermissionFilter
  onFilterChange: (filter: PermissionFilter) => void
}) {
  const modules = [...new Set(permissions.map((p) => p.module))]
  const visible = (p: PermissionCatalogEntry) =>
    filter === 'all' || checked.has(p.key) === (filter === 'on')
  const shown = permissions.filter(visible).length

  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
        <Info size={14} className="mt-0.5 shrink-0" />
        <span>
          El catálogo de permisos <strong>no se edita desde acá</strong>, y no
          es una funcionalidad que falte: cada permiso es un punto de control
          escrito dentro de una política de la base. Crear la clave desde una
          pantalla no haría que ninguna política la consulte. Las claves nuevas
          llegan por migración, junto con el código que las mira.
        </span>
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* El conteo es sobre el catálogo que existe hoy, no sobre uno futuro. */}
        <p className="text-sm font-medium">
          {checked.size} de {permissions.length} permisos
        </p>
        <SegmentedControl
          size="sm"
          ariaLabel="Qué permisos listar"
          options={FILTER_OPTIONS}
          value={filter}
          onChange={(value) => onFilterChange(value as PermissionFilter)}
        />
      </div>

      {shown === 0 && (
        <p className="rounded border border-(--color-line) px-3 py-4 text-center text-sm text-(--color-ink-soft)">
          {filter === 'on'
            ? 'Este rol no tiene ningún permiso.'
            : 'Este rol ya tiene todos los permisos.'}
        </p>
      )}

      {modules.map((module) => {
        const all = permissions.filter((p) => p.module === module)
        const rows = all.filter(visible)
        if (rows.length === 0) {
          return null
        }
        const on = all.filter((p) => checked.has(p.key)).length

        return (
          <details
            key={module}
            open
            className="group rounded border border-(--color-line) bg-(--color-surface) [&[open]>summary]:border-b [&[open]>summary]:border-(--color-line)"
          >
            <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold select-none">
              {moduleLabel(module)}
              <span className="ml-auto text-xs font-normal text-(--color-ink-faint)">
                {on} de {all.length}
              </span>
            </summary>

            <ul className="divide-y divide-(--color-line)">
              {rows.map((p) => {
                const reason = disabledReasonFor(p.key)
                const isOn = checked.has(p.key)

                return (
                  <li
                    key={p.key}
                    id={`perm-${p.key}`}
                    className={cn(
                      'flex items-start gap-3 px-4 py-3',
                      changed.has(p.key) && 'bg-(--color-copper)/5',
                    )}
                  >
                    <Switch
                      checked={isOn}
                      onChange={(next) => onToggle(p.key, next)}
                      disabled={reason != null}
                      size="sm"
                      ariaLabel={p.name}
                      className={cn('mt-0.5', reason != null && 'shrink-0')}
                    />

                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {p.name}
                        {changed.has(p.key) && (
                          <span className="badge border-transparent bg-(--color-copper)/15 text-(--color-copper)">
                            Sin guardar
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-(--color-ink-soft)">
                        {p.description}
                      </p>

                      {reason != null && (
                        <p
                          title={reason}
                          className="mt-1 flex items-start gap-1.5 text-xs text-(--color-ink-faint)"
                        >
                          <Lock size={12} className="mt-0.5 shrink-0" />
                          {reason}
                        </p>
                      )}

                      <details className="mt-1">
                        <summary className="cursor-pointer list-none text-xs text-(--color-ink-faint) hover:text-(--color-ink-soft)">
                          Dónde se aplica · <code>{p.key}</code>
                        </summary>
                        <p className="mt-1 rounded bg-(--color-surface-2) px-2 py-1.5 font-mono text-[11px] leading-relaxed break-words text-(--color-ink-soft)">
                          {p.enforcedAt}
                        </p>
                      </details>
                    </div>
                  </li>
                )
              })}
            </ul>
          </details>
        )
      })}
    </div>
  )
}
