import { useState } from 'react'
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import { XCell } from '@/features/cotizaciones/components/x-cell'
import type { WizardSectionProps } from '@/features/cotizaciones/usa/types'

interface AdvancedConfigSectionProps extends WizardSectionProps {
  showPolicy: boolean
  advancedModified: boolean
  onReset: () => void
}

export function AdvancedConfigSection({
  state,
  update,
  defaults,
  computed,
  showPolicy,
  advancedModified,
  onReset,
}: AdvancedConfigSectionProps) {
  const [open, setOpen] = useState(false)
  const live = useLive()

  return (
    <div className="card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          Configuración avanzada
          {advancedModified && (
            <span className="badge badge-copper text-xs">modificada</span>
          )}
        </span>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {open && (
        <div className="space-y-6 border-t border-(--color-line) p-5">
          <p className="text-xs text-(--color-ink-faint)">
            Valores derivados de Configuración. Clic edita el monto · doble clic
            edita el %.
          </p>

          {/* CIF */}
          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
              Componentes CIF
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <XCell
                label="Flete marítimo (USD)"
                value={state.flete}
                onChange={(v) => update({ flete: v })}
                defaultValue={defaults.flete}
              />
              <XCell
                label="% Seguro"
                value={state.sure_percent}
                onChange={(v) => update({ sure_percent: v })}
                defaultValue={defaults.sure_percent}
                format="pct"
                inputStep={0.001}
              />
              <XCell
                label="Gastos PTO (USD)"
                value={state.gto_pto}
                onChange={(v) => update({ gto_pto: v })}
                defaultValue={defaults.gto_pto}
              />
              <XCell
                label="Gastos garaje (USD)"
                value={state.gto_garage}
                onChange={(v) => update({ gto_garage: v })}
                defaultValue={defaults.gto_garage}
              />
              <XCell
                label="Utilidad (USD)"
                value={state.utility}
                onChange={(v) => update({ utility: v })}
                defaultValue={defaults.utility}
              />
            </div>
            <div className="mt-2 flex items-center justify-between rounded bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
              <span>CIF (base imponible)</span>
              <span className="font-mono font-medium">
                {fmtUsd(computed.computed_cif, live)}
              </span>
            </div>
          </div>

          {/* Póliza */}
          {showPolicy && (
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                Póliza
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <XCell
                  label="Factura garaje"
                  value={state.policy_garage_invoice}
                  onChange={(v) => update({ policy_garage_invoice: v })}
                  defaultValue={defaults.policy_garage_invoice}
                />
                <XCell
                  label="Agencia"
                  value={state.policy_agencia}
                  onChange={(v) => update({ policy_agencia: v })}
                  defaultValue={defaults.policy_agencia}
                />
                <XCell
                  label="Gas y SAO"
                  value={state.policy_gas_and_sao}
                  onChange={(v) => update({ policy_gas_and_sao: v })}
                  defaultValue={defaults.policy_gas_and_sao}
                />
                <XCell
                  label="Factura ventas"
                  value={state.policy_sales_invoice}
                  onChange={(v) => update({ policy_sales_invoice: v })}
                  defaultValue={defaults.policy_sales_invoice}
                />
                <XCell
                  label="Almacenaje"
                  value={state.policy_storage}
                  onChange={(v) => update({ policy_storage: v })}
                  defaultValue={defaults.policy_storage}
                />
              </div>
              <div className="mt-2 flex items-center justify-between rounded bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
                <span>Total póliza</span>
                <span className="font-mono font-medium">
                  {fmtUsd(computed.computed_policy, live)}
                </span>
              </div>
            </div>
          )}

          {advancedModified && (
            <button
              type="button"
              onClick={onReset}
              className="btn btn-ghost btn-sm gap-1.5"
            >
              <RotateCcw size={12} />
              Restablecer configuración
            </button>
          )}
        </div>
      )}
    </div>
  )
}
