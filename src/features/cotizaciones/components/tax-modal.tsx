'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { createClient } from '@/lib/supabase/client'
import type { TaxVehicleType, TaxIceBracket } from '@/types/database'

function pct(n: number): string {
  return `${parseFloat((n * 100).toFixed(2))}%`.replace('.', ',')
}

const cellBtn =
  'rounded px-1.5 py-0.5 font-mono text-xs font-semibold transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)'

const thCls =
  'px-3 py-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)'

export function TaxModal({
  open,
  onClose,
  onSelectGa,
  onSelectIva,
  onSelectIce,
}: {
  open: boolean
  onClose: () => void
  onSelectGa: (v: number) => void
  onSelectIva: (v: number) => void
  onSelectIce: (v: number) => void
}) {
  const currentYear = new Date().getFullYear()
  const [loading, setLoading] = useState(false)
  const [vehicleTypes, setVehicleTypes] = useState<TaxVehicleType[]>([])
  const [iceBrackets, setIceBrackets] = useState<TaxIceBracket[]>([])

  // Al abrir, entra en estado de carga de inmediato (durante el render);
  // el efecto de abajo sólo dispara el fetch y aplica el resultado async.
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setLoading(true)
    }
  }

  const load = useCallback(() => {
    const supabase = createClient()
    Promise.all([
      supabase
        .from('tax_vehicle_types')
        .select('*')
        .eq('is_active', true)
        .order('sort_order')
        .returns<TaxVehicleType[]>(),
      supabase
        .from('tax_ice_brackets')
        .select('*')
        .eq('is_active', true)
        .order('sort_order')
        .returns<TaxIceBracket[]>(),
    ]).then(([vt, ib]) => {
      setVehicleTypes(vt.data ?? [])
      setIceBrackets(ib.data ?? [])
      setLoading(false)
    })
  }, [])

  useEffect(() => {
    if (open) {
      load()
    }
  }, [open, load])

  function pick(fn: (v: number) => void, v: number) {
    fn(v)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Referencia de impuestos"
      size="md"
    >
      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2
            size={20}
            className="animate-spin text-(--color-ink-faint)"
          />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Tabla 1 — resumen por tipo de vehículo */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
              Impuestos por tipo de vehículo
            </p>
            <div className="overflow-hidden rounded-lg border border-(--color-line)">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
                    <th className={`${thCls} text-left`}>Tipo de vehículo</th>
                    <th className={`${thCls} text-center`}>GA</th>
                    <th className={`${thCls} text-center`}>IVA</th>
                    <th className={`${thCls} text-center`}>ICE</th>
                  </tr>
                </thead>
                <tbody>
                  {vehicleTypes.map(({ id, label, ga, iva, ice }, i) => (
                    <tr
                      key={id}
                      className={i > 0 ? 'border-t border-(--color-line)' : ''}
                    >
                      <td className="px-3 py-2.5 text-xs">{label}</td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => pick(onSelectGa, ga)}
                          className={cellBtn}
                        >
                          {pct(ga)}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => pick(onSelectIva, iva)}
                          className={cellBtn}
                        >
                          {pct(iva)}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {ice !== null ? (
                          <button
                            type="button"
                            onClick={() => pick(onSelectIce, ice)}
                            className={cellBtn}
                          >
                            {pct(ice)}
                          </button>
                        ) : (
                          <span className="text-xs italic text-(--color-ink-faint)">
                            variable
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tabla 2 — ICE por año y cilindrada */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
              ICE según año y cilindrada
            </p>
            <div className="overflow-hidden rounded-lg border border-(--color-line)">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
                    <th className={`${thCls} text-left`}>Año</th>
                    <th className={`${thCls} text-left`}>Cilindrada (cc)</th>
                    <th className={`${thCls} text-right`}>ICE</th>
                  </tr>
                </thead>
                <tbody>
                  {iceBrackets.map(
                    ({ id, year_offset, displacement, ice }, i) => {
                      const year = currentYear + year_offset
                      const yearLabel =
                        year_offset === 0
                          ? `${year} (año actual)`
                          : `${year} (año anterior)`
                      return (
                        <tr
                          key={id}
                          onClick={() => pick(onSelectIce, ice)}
                          className={`cursor-pointer transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper) ${
                            i > 0 ? 'border-t border-(--color-line)' : ''
                          }`}
                        >
                          <td className="px-3 py-2.5 text-xs">{yearLabel}</td>
                          <td className="px-3 py-2.5 text-xs">
                            {displacement}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold">
                            {pct(ice)}
                          </td>
                        </tr>
                      )
                    },
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-xs text-(--color-ink-faint)">
            Haz clic en un porcentaje para aplicarlo a la celda correspondiente.
          </p>
        </div>
      )}
    </Modal>
  )
}
