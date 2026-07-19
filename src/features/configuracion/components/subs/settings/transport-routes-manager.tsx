'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus, Trash2, Pencil, ChevronDown } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import type { TransportRoute, TransportRate } from '@/types/database'

type ActionResult = { ok?: boolean; error?: string }

type RouteWithRates = TransportRoute & { rates: TransportRate[] }

export function TransportRoutesManager({
  routes,
  onUpdateRoute,
  onCreateRate,
  onUpdateRate,
  onDeleteRate,
}: {
  routes: RouteWithRates[]
  onUpdateRoute: (id: string, fd: FormData) => Promise<ActionResult>
  onCreateRate: (routeId: string, fd: FormData) => Promise<ActionResult>
  onUpdateRate: (id: string, fd: FormData) => Promise<ActionResult>
  onDeleteRate: (id: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [expandedId, setExpandedId] = useState<string | null>(
    routes[0]?.id ?? null,
  )

  return (
    <div className="space-y-3">
      {routes.map((route) => (
        <RouteCard
          key={route.id}
          route={route}
          expanded={expandedId === route.id}
          onToggle={() =>
            setExpandedId((v) => (v === route.id ? null : route.id))
          }
          onUpdateRoute={onUpdateRoute}
          onCreateRate={onCreateRate}
          onUpdateRate={onUpdateRate}
          onDeleteRate={onDeleteRate}
          onChanged={() => router.refresh()}
        />
      ))}
    </div>
  )
}

function RouteCard({
  route,
  expanded,
  onToggle,
  onUpdateRoute,
  onCreateRate,
  onUpdateRate,
  onDeleteRate,
  onChanged,
}: {
  route: RouteWithRates
  expanded: boolean
  onToggle: () => void
  onUpdateRoute: (id: string, fd: FormData) => Promise<ActionResult>
  onCreateRate: (routeId: string, fd: FormData) => Promise<ActionResult>
  onUpdateRate: (id: string, fd: FormData) => Promise<ActionResult>
  onDeleteRate: (id: string) => Promise<ActionResult>
  onChanged: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [addingRate, setAddingRate] = useState(false)
  const [editingRateId, setEditingRateId] = useState<string | null>(null)

  async function run(fn: () => Promise<ActionResult>, after?: () => void) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      return setError(res.error)
    }
    after?.()
    onChanged()
  }

  return (
    <div className="card overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between p-4 text-left transition-colors hover:bg-(--color-surface-2)"
      >
        <div>
          <p className="font-semibold">{route.name}</p>
          <p className="text-xs text-(--color-ink-faint)">
            {route.origins.join(', ') || 'Sin orígenes'} · {route.rates.length}{' '}
            tarifa(s)
          </p>
        </div>
        <ChevronDown
          className={`shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}
          size={16}
        />
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-(--color-line) p-4">
          <form
            action={(fd) => run(() => onUpdateRoute(route.id, fd))}
            className="grid gap-3 sm:grid-cols-2"
          >
            <Field label="Nombre">
              <input name="name" defaultValue={route.name} className="input" />
            </Field>
            <Field label="Orígenes" hint="Separados por coma">
              <input
                name="origins"
                defaultValue={route.origins.join(', ')}
                className="input"
              />
            </Field>
            <Field label="Nota (opcional)">
              <input
                name="note"
                defaultValue={route.note ?? ''}
                className="input"
              />
            </Field>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy}
                className="btn btn-copper btn-sm"
              >
                {busy && <Loader2 size={14} className="animate-spin" />} Guardar
                ruta
              </button>
            </div>
          </form>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="kicker">Tarifas</p>
              <button
                type="button"
                onClick={() => setAddingRate((v) => !v)}
                className="btn btn-ghost btn-sm"
              >
                <Plus size={13} /> Nueva tarifa
              </button>
            </div>

            {addingRate && (
              <form
                action={(fd) =>
                  run(
                    () => onCreateRate(route.id, fd),
                    () => setAddingRate(false),
                  )
                }
                className="mb-3 grid gap-3 rounded border border-(--color-line) bg-(--color-surface-2) p-3 sm:grid-cols-2"
              >
                <Field label="Categoría *">
                  <input name="category" required className="input text-sm" />
                </Field>
                <Field label="Orden">
                  <input
                    name="sort_order"
                    type="number"
                    defaultValue={route.rates.length}
                    className="input text-sm"
                  />
                </Field>
                <Field label="Precio oficina">
                  <input
                    name="office_price"
                    type="number"
                    step="0.01"
                    className="input text-sm"
                  />
                </Field>
                <Field label="Precio cliente">
                  <input
                    name="client_price"
                    type="number"
                    step="0.01"
                    className="input text-sm"
                  />
                </Field>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn btn-copper btn-sm"
                  >
                    {busy && <Loader2 size={14} className="animate-spin" />}{' '}
                    Crear tarifa
                  </button>
                </div>
              </form>
            )}

            <ul className="space-y-1.5">
              {route.rates.map((rate) => (
                <li
                  key={rate.id}
                  className="rounded border border-(--color-line) px-3 py-2 text-sm"
                >
                  {editingRateId === rate.id ? (
                    <form
                      action={(fd) =>
                        run(
                          () => onUpdateRate(rate.id, fd),
                          () => setEditingRateId(null),
                        )
                      }
                      className="grid gap-3 sm:grid-cols-2"
                    >
                      <Field label="Categoría *">
                        <input
                          name="category"
                          required
                          defaultValue={rate.category}
                          className="input text-sm"
                        />
                      </Field>
                      <Field label="Orden">
                        <input
                          name="sort_order"
                          type="number"
                          defaultValue={rate.sort_order}
                          className="input text-sm"
                        />
                      </Field>
                      <Field label="Precio oficina">
                        <input
                          name="office_price"
                          type="number"
                          step="0.01"
                          defaultValue={rate.office_price ?? ''}
                          className="input text-sm"
                        />
                      </Field>
                      <Field label="Precio cliente">
                        <input
                          name="client_price"
                          type="number"
                          step="0.01"
                          defaultValue={rate.client_price ?? ''}
                          className="input text-sm"
                        />
                      </Field>
                      <label className="flex items-center gap-2 self-end pb-2 text-sm">
                        <input
                          type="checkbox"
                          name="is_active"
                          defaultChecked={rate.is_active}
                        />
                        Activo
                      </label>
                      <div className="flex gap-2 sm:col-span-2">
                        <button
                          type="submit"
                          disabled={busy}
                          className="btn btn-copper btn-sm"
                        >
                          {busy && (
                            <Loader2 size={14} className="animate-spin" />
                          )}{' '}
                          Guardar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingRateId(null)}
                          className="btn btn-ghost btn-sm"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between">
                      <span>
                        {rate.category}
                        {!rate.is_active && (
                          <span className="ml-2 badge text-[10px] text-(--color-ink-faint)">
                            Inactivo
                          </span>
                        )}
                        <span className="ml-2 text-xs text-(--color-ink-faint)">
                          Of: {rate.office_price ?? '—'} · Cli:{' '}
                          {rate.client_price ?? '—'}
                        </span>
                      </span>
                      <span className="flex items-center gap-1">
                        <button
                          onClick={() => setEditingRateId(rate.id)}
                          className="text-(--color-ink-faint) hover:text-(--color-copper)"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => run(() => onDeleteRate(rate.id))}
                          disabled={busy}
                          className="text-(--color-ink-faint) hover:text-(--color-rust)"
                        >
                          <Trash2 size={14} />
                        </button>
                      </span>
                    </div>
                  )}
                </li>
              ))}
              {route.rates.length === 0 && (
                <li className="text-sm text-(--color-ink-faint)">
                  Sin tarifas configuradas.
                </li>
              )}
            </ul>
          </div>

          {error && <p className="text-sm text-(--color-rust)">{error}</p>}
        </div>
      )}
    </div>
  )
}
