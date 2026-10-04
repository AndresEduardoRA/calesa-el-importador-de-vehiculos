'use client'

import { Archive, LogOut } from 'lucide-react'
import {
  countNoun,
  FLOW_STRUCTURE,
  nounForms,
  type FlowKind,
  type FlowModel,
} from '@/features/configuracion/lib/flow-model'
import {
  resolveFlowRules,
  type FlowRules,
} from '@/features/configuracion/lib/flow-rules'
import { FlowNode } from './flow-node'

/**
 * «El camino»: la cadena completa en filas de `CHAIN_ROW_SIZE` nodos, más
 * las dos secciones que el prototipo pone abajo.
 *
 * **Las flechas del tronco son rieles, no aristas dirigidas.** Es una decisión
 * del prototipo y tiene motivo: «Cancelado» llega desde casi todas las fases, y
 * dibujar esas curvas cruzando el gráfico taparía el camino principal. Las
 * salidas se listan aparte, y el detalle exacto de quién salta a dónde vive en
 * el inspector, que sí es fiel al grafo.
 */
export function FlowChain({
  kind = 'usa',
  rules = resolveFlowRules(kind),
  model,
  selectedId,
  showRequirements,
  onSelect,
}: {
  kind?: FlowKind
  rules?: FlowRules
  model: FlowModel
  selectedId: string | null
  showRequirements: boolean
  onSelect: (id: string) => void
}) {
  const { noun } = FLOW_STRUCTURE[kind]
  const f = nounForms(kind)

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-surface)">
      <div className="flex flex-wrap items-center gap-2.5 border-b border-(--color-line) px-4 py-3">
        <span className="text-[13.5px] font-semibold text-(--color-ink)">
          El camino principal
        </span>
        <span className="font-mono text-[12px] text-(--color-ink-faint)">
          {model.chain.length} fases
        </span>
        <span className="flex-1" />
        <span className="flex items-center gap-1.5 text-[11.5px] text-(--color-ink-faint)">
          <span className="h-0.5 w-3.5 bg-(--color-line-strong)" />
          {f.el} {noun.one} avanza por acá
        </span>
      </div>

      <div className="px-4 pt-5 pb-5">
        {model.chainRows.map((row, ri) => (
          <div key={row[0]?.state.id ?? ri} className="mb-5 last:mb-0">
            <div className="grid grid-cols-2 items-stretch sm:grid-cols-3 lg:grid-cols-5">
              {row.map((vm, i) => (
                <FlowNode
                  key={vm.state.id}
                  rules={rules}
                  vm={vm}
                  selected={vm.state.id === selectedId}
                  kind={kind}
                  showRequirements={showRequirements}
                  railLeft={i > 0}
                  railRight={i < row.length - 1}
                  onSelect={() => onSelect(vm.state.id)}
                />
              ))}
            </div>
            {ri < model.chainRows.length - 1 && (
              <div className="mt-3.5 flex items-center gap-2 text-[11px] text-(--color-ink-faint)">
                <span className="h-px flex-1 bg-(--color-line)" />
                sigue abajo
                <span className="h-px flex-1 bg-(--color-line)" />
              </div>
            )}
          </div>
        ))}

        {model.exits.length > 0 && (
          <section className="mt-2 border-t border-dashed border-(--color-line) pt-4">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <LogOut size={13} className="text-(--color-rust-ink)" />
              <span className="text-[11px] font-semibold tracking-[0.09em] text-(--color-rust-ink) uppercase">
                Salidas del camino
              </span>
              <span className="text-[11.5px] text-(--color-ink-faint)">
                {f.El} {noun.one} se va de la cadena y no vuelve.
              </span>
            </div>
            <p className="m-0 mb-3 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
              No se dibujan las flechas a propósito: llegan desde casi todas las
              fases, y esas curvas cruzando el gráfico taparían el camino
              principal. El detalle de cada una está en el inspector.
            </p>
            <div className="flex flex-wrap gap-2.5">
              {model.exits.map((vm) => (
                <button
                  key={vm.state.id}
                  type="button"
                  onClick={() => onSelect(vm.state.id)}
                  className="w-[210px] rounded-xl border border-dashed border-(--color-rust-ink)/40 bg-(--color-surface) px-3 py-2.5 text-left"
                >
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 flex-none rounded-full"
                      style={{ background: vm.state.color }}
                    />
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-(--color-ink)">
                      {vm.state.name}
                    </span>
                    <span className="flex-none rounded-lg bg-(--color-surface-3) px-1.5 py-px text-[9.5px] font-semibold text-(--color-ink-soft)">
                      fin
                    </span>
                  </div>
                  <p className="m-0 text-[11.5px] leading-snug text-(--color-ink-faint)">
                    Llega desde {vm.incoming.length}{' '}
                    {vm.incoming.length === 1 ? 'fase' : 'fases'} ·{' '}
                    {countNoun(kind, vm.vehicles)}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}

        {model.retired.length > 0 && (
          <section className="mt-4 border-t border-dashed border-(--color-line) pt-4">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <Archive size={13} className="text-(--color-ink-faint)" />
              <span className="text-[11px] font-semibold tracking-[0.09em] text-(--color-ink-faint) uppercase">
                Jubiladas
              </span>
              <span className="text-[11.5px] text-(--color-ink-faint)">
                Fuera de las opciones futuras, pero siguen siendo el estado
                actual de {noun.many} {f.viejos}.
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {model.retired.map((vm) => (
                <button
                  key={vm.state.id}
                  type="button"
                  onClick={() => onSelect(vm.state.id)}
                  className="flex items-center gap-2 rounded-full border border-(--color-line) bg-(--color-paper-soft) px-3 py-1 text-[12px] text-(--color-ink-soft)"
                >
                  <span
                    className="h-2 w-2 flex-none rounded-full opacity-50"
                    style={{ background: vm.state.color }}
                  />
                  {vm.state.name}
                  <span className="font-mono text-[11px] text-(--color-ink-faint)">
                    {vm.vehicles}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
