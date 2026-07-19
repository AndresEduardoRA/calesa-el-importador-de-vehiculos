'use client'

import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { Search } from 'lucide-react'
import { useCallback } from 'react'
import type { VehicleState } from '@/types/database'

interface ExtraFilter {
  param: string
  label: string
  options: { value: string; label: string }[]
}

export function FilterBar({
  states,
  placeholder = 'Buscar…',
  extraFilters,
}: {
  states?: Pick<VehicleState, 'id' | 'name' | 'color'>[] | undefined
  placeholder?: string | undefined
  extraFilters?: ExtraFilter[] | undefined
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  const setParam = useCallback(
    (key: string, value: string | null) => {
      const next = new URLSearchParams(params.toString())
      if (value) {
        next.set(key, value)
      } else {
        next.delete(key)
      }
      next.delete('page')
      router.push(`${pathname}?${next.toString()}`)
    },
    [params, pathname, router],
  )

  const active = params.get('estado')

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-ink-faint)]"
        />
        <input
          defaultValue={params.get('q') ?? ''}
          placeholder={placeholder}
          className="input pl-9"
          onChange={(e) => {
            const v = e.target.value
            const t = setTimeout(() => setParam('q', v || null), 350)
            return () => clearTimeout(t)
          }}
        />
      </div>

      {states && states.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setParam('estado', null)}
            className="badge"
            style={
              !active
                ? {
                    background: 'var(--color-ink)',
                    color: 'var(--color-paper)',
                    borderColor: 'var(--color-ink)',
                  }
                : undefined
            }
          >
            Todos
          </button>
          {states.map((s) => (
            <button
              key={s.id}
              onClick={() => setParam('estado', active === s.id ? null : s.id)}
              className="badge"
              style={
                active === s.id
                  ? { background: s.color, color: '#fff', borderColor: s.color }
                  : undefined
              }
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: s.color }}
              />
              {s.name}
            </button>
          ))}
        </div>
      )}

      {extraFilters?.map((f) => {
        const activeVal = params.get(f.param)
        return (
          <div key={f.param} className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-[var(--color-ink-faint)]">
              {f.label}:
            </span>
            <button
              onClick={() => setParam(f.param, null)}
              className="badge"
              style={
                !activeVal
                  ? {
                      background: 'var(--color-ink)',
                      color: 'var(--color-paper)',
                      borderColor: 'var(--color-ink)',
                    }
                  : undefined
              }
            >
              Todos
            </button>
            {f.options.map((o) => (
              <button
                key={o.value}
                onClick={() =>
                  setParam(f.param, activeVal === o.value ? null : o.value)
                }
                className="badge"
                style={
                  activeVal === o.value
                    ? {
                        background: 'var(--color-copper)',
                        color: '#fff',
                        borderColor: 'var(--color-copper)',
                      }
                    : undefined
                }
              >
                {o.label}
              </button>
            ))}
          </div>
        )
      })}
    </div>
  )
}
