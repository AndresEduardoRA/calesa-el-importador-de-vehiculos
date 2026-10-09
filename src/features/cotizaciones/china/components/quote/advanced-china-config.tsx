'use client'

import { useState } from 'react'
import { RotateCcw, SlidersHorizontal } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { Modal } from '@/components/ui/modal'
import { XCell } from '@/features/cotizaciones/components/x-cell'
import type { ChinaInputs } from '@/features/cotizaciones/china/lib/build-quote-china'
import type { ChinaState } from '@/features/cotizaciones/china/types'
import {
  POLICY_MANUAL_DISABLED_REASON,
  policyManualCellProps,
} from '@/features/cotizaciones/china/components/quote/policy-cell'

export function AdvancedChinaConfig({
  state,
  defaults,
  update,
  cif,
  policyTotal,
  modified,
  onReset,
  policyManual = false,
}: {
  state: ChinaState
  defaults: ChinaInputs
  update: (u: Partial<ChinaState>) => void
  cif: number
  policyTotal: number
  modified: boolean
  onReset: () => void
  /** Póliza manual: todas las celdas (y «Restablecer») quedan deshabilitadas. */
  policyManual?: boolean
}) {
  const policyCellProps = policyManualCellProps(policyManual)
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-secondary w-full justify-center gap-1.5"
      >
        <SlidersHorizontal size={14} />
        avanzado
        {modified && (
          <span className="badge badge-copper text-xs">modificada</span>
        )}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Configuración avanzada"
        size="lg"
      >
        <div className="space-y-6">
          <p className="text-xs text-(--color-ink-faint)">
            Constantes de la póliza (base = compra China). Clic edita el valor
            de esta cotización; el ⚙ (solo admin) cambia el valor por defecto.
          </p>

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
                defaultSetting={{ key: 'quote_flete', label: 'Flete marítimo' }}
                {...policyCellProps}
              />
              <XCell
                label="% Seguro"
                value={state.sure_percent}
                onChange={(v) => update({ sure_percent: v })}
                defaultValue={defaults.sure_percent}
                format="pct"
                inputStep={0.001}
                defaultSetting={{ key: 'quote_sure_percent', label: 'Seguro' }}
                {...policyCellProps}
              />
              <XCell
                label="Gastos PTO (USD)"
                value={state.gto_pto}
                onChange={(v) => update({ gto_pto: v })}
                defaultValue={defaults.gto_pto}
                defaultSetting={{ key: 'quote_gto_pto', label: 'Gastos PTO' }}
                {...policyCellProps}
              />
              <XCell
                label="Gastos garaje (USD)"
                value={state.gto_garage}
                onChange={(v) => update({ gto_garage: v })}
                defaultValue={defaults.gto_garage}
                defaultSetting={{
                  key: 'quote_gto_garage',
                  label: 'Gastos garaje',
                }}
                {...policyCellProps}
              />
              <XCell
                label="Utilidad (USD)"
                value={state.utility}
                onChange={(v) => update({ utility: v })}
                defaultValue={defaults.utility}
                defaultSetting={{ key: 'quote_utility', label: 'Utilidad' }}
                {...policyCellProps}
              />
            </div>
            <div className="mt-2 flex items-center justify-between rounded bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
              <span>CIF (base imponible)</span>
              <span className="font-mono font-medium">{fmtUsd(cif)}</span>
            </div>
          </div>

          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
              Póliza / despacho
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <XCell
                label="Factura garaje"
                value={state.policy_garage_invoice}
                onChange={(v) => update({ policy_garage_invoice: v })}
                defaultValue={defaults.policy_garage_invoice}
                defaultSetting={{
                  key: 'quote_policy_garage_invoice',
                  label: 'Factura garaje',
                }}
                {...policyCellProps}
              />
              <XCell
                label="Agencia"
                value={state.policy_agencia}
                onChange={(v) => update({ policy_agencia: v })}
                defaultValue={defaults.policy_agencia}
                defaultSetting={{
                  key: 'quote_policy_agencia',
                  label: 'Agencia',
                }}
                {...policyCellProps}
              />
              <XCell
                label="Gas y SAO"
                value={state.policy_gas_and_sao}
                onChange={(v) => update({ policy_gas_and_sao: v })}
                defaultValue={defaults.policy_gas_and_sao}
                defaultSetting={{
                  key: 'quote_policy_gas_and_sao',
                  label: 'Gas y SAO',
                }}
                {...policyCellProps}
              />
              <XCell
                label="Factura ventas"
                value={state.policy_sales_invoice}
                onChange={(v) => update({ policy_sales_invoice: v })}
                defaultValue={defaults.policy_sales_invoice}
                defaultSetting={{
                  key: 'quote_policy_sales_invoice',
                  label: 'Factura ventas',
                }}
                {...policyCellProps}
              />
              <XCell
                label="Almacenaje"
                value={state.policy_storage}
                onChange={(v) => update({ policy_storage: v })}
                defaultValue={defaults.policy_storage}
                defaultSetting={{
                  key: 'quote_policy_storage',
                  label: 'Almacenaje',
                }}
                {...policyCellProps}
              />
            </div>
            <div className="mt-2 flex items-center justify-between rounded bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft)">
              <span>Total despacho</span>
              <span className="font-mono font-medium">
                {fmtUsd(policyTotal)}
              </span>
            </div>
          </div>

          {modified && (
            <button
              type="button"
              onClick={onReset}
              disabled={policyManual}
              title={policyManual ? POLICY_MANUAL_DISABLED_REASON : undefined}
              className="btn btn-ghost btn-sm gap-1.5 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCcw size={12} /> Restablecer configuración
            </button>
          )}
        </div>
      </Modal>
    </>
  )
}
