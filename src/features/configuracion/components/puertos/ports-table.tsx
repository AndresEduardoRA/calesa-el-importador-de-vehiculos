'use client'

import { Pencil, ToggleLeft, ToggleRight, Trash2 } from 'lucide-react'
import type { Port } from '@/types/database'

interface PortsTableProps {
  country: string
  ports: readonly Port[]
  selectedPortId: string | null
  onSelectPort: (port: Port) => void
  onEditPort: (port: Port) => void
  onToggleAvailability: (port: Port) => void
  onDeletePort: (port: Port) => void
}

export function PortsTable({
  country,
  ports,
  selectedPortId,
  onSelectPort,
  onEditPort,
  onToggleAvailability,
  onDeletePort,
}: PortsTableProps) {
  return (
    <div className="rounded-xl border border-(--color-line) overflow-hidden">
      <div className="border-b border-(--color-line) bg-(--color-surface-2) px-4 py-2.5">
        <p className="text-sm font-semibold">Puertos de {country}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-(--color-ink-faint)">
              <th className="px-4 py-2 font-medium">Puerto</th>
              <th className="px-4 py-2 font-medium">Código</th>
              <th className="px-4 py-2 font-medium">Ciudad</th>
              <th className="px-4 py-2 font-medium">Estado</th>
              <th className="px-4 py-2 font-medium text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {ports.map((port) => {
              const selected = port.id === selectedPortId
              return (
                <tr
                  key={port.id}
                  onClick={() => onSelectPort(port)}
                  className={`cursor-pointer border-t border-(--color-line) transition ${
                    selected
                      ? 'bg-(--color-copper-soft)'
                      : 'hover:bg-(--color-surface-2)'
                  }`}
                >
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ background: port.color }}
                      />
                      <span className="font-medium">{port.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-(--color-ink-soft)">
                    {port.code ?? '—'}
                  </td>
                  <td className="px-4 py-2.5 text-(--color-ink-soft)">
                    {port.city ?? '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`badge text-xs ${port.is_available ? 'badge-pine' : ''}`}
                    >
                      {port.is_available ? 'Disponible' : 'No disponible'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onEditPort(port)
                        }}
                        className="btn btn-ghost btn-sm min-h-11 min-w-11 md:min-h-0 md:min-w-0"
                        title="Editar"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onToggleAvailability(port)
                        }}
                        className="btn btn-ghost btn-sm min-h-11 min-w-11 md:min-h-0 md:min-w-0"
                        title={port.is_available ? 'Desactivar' : 'Activar'}
                      >
                        {port.is_available ? (
                          <ToggleRight
                            size={14}
                            className="text-(--color-pine)"
                          />
                        ) : (
                          <ToggleLeft size={14} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onDeletePort(port)
                        }}
                        className="btn btn-ghost btn-sm min-h-11 min-w-11 md:min-h-0 md:min-w-0 text-(--color-rust-ink)"
                        title="Eliminar"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
            {ports.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-8 text-center text-sm text-(--color-ink-faint)"
                >
                  No hay puertos en {country}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
