import { describe, expect, it } from 'vitest'
import {
  canRunCustomsAction,
  customsRowAction,
  taxDueLabel,
  type DeclarationTaxStatus,
  type TaxPaymentStatus,
} from './tax-payment'

const TODAY = '2026-09-08'

function tax(
  status: TaxPaymentStatus,
  overrides: Partial<DeclarationTaxStatus> = {},
): DeclarationTaxStatus {
  return {
    declarationId: 'd1',
    taxDueDate: '2026-09-20',
    activeVehicles: 3,
    paidVehicles: status === 'pagado' ? 3 : status === 'parcial' ? 2 : 0,
    lastPaymentDate: status === 'sin-pago' ? null : '2026-07-12',
    amountUsd: status === 'sin-pago' ? null : 6427.54,
    vehiclesWithReceipt: status === 'pagado' ? 3 : status === 'parcial' ? 2 : 0,
    status,
    ...overrides,
  }
}

describe('taxDueLabel', () => {
  it('pagada muestra la fecha del último vehículo cubierto', () => {
    const l = taxDueLabel(
      { duiNumber: '2026-C-104588', tax: tax('pagado') },
      TODAY,
    )
    expect(l).toEqual({ text: 'Pagado el 12 jul', tone: 'ok', hint: null })
  })

  it('pagada le gana al plazo vencido: pagar apaga la alarma', () => {
    const l = taxDueLabel(
      {
        duiNumber: '2026-C-104588',
        tax: tax('pagado', { taxDueDate: '2026-07-14' }),
      },
      TODAY,
    )
    expect(l.tone).toBe('ok')
    expect(l.text).toBe('Pagado el 12 jul')
  })

  it('monto sin comprobante sigue contando como pagada, y lo dice', () => {
    const l = taxDueLabel(
      {
        duiNumber: '2026-C-104588',
        tax: tax('pagado', { vehiclesWithReceipt: 1 }),
      },
      TODAY,
    )
    expect(l.text).toBe('Pagado el 12 jul')
    expect(l.hint).toBe('Falta el comprobante en 2 de 3')
  })

  it('cobertura parcial NO dice pagado: el plazo sigue mandando', () => {
    const l = taxDueLabel(
      {
        duiNumber: '2026-C-105012',
        tax: tax('parcial', { taxDueDate: '2026-08-09' }),
      },
      TODAY,
    )
    expect(l.text).toBe('Vencido hace 30 d')
    expect(l.tone).toBe('critico')
    expect(l.hint).toBe('Parcial: 2 de 3 pagados')
  })

  it('una DUI sin vehículos nunca se lee como pagada', () => {
    const l = taxDueLabel(
      {
        duiNumber: '2026-C-999',
        tax: tax('sin-vehiculos', {
          activeVehicles: 0,
          paidVehicles: 0,
          taxDueDate: '2026-08-09',
        }),
      },
      TODAY,
    )
    expect(l.text).toBe('Vencido hace 30 d')
    expect(l.hint).toBe('Sin vehículos amparados')
  })

  it('sin DUI usa el copy del prototipo; con DUI y sin plazo, otro', () => {
    const sinDui = taxDueLabel(
      { duiNumber: null, tax: tax('sin-pago', { taxDueDate: null }) },
      TODAY,
    )
    expect(sinDui).toEqual({
      text: 'Sin plazo: falta el DUI',
      tone: 'pendiente',
      hint: null,
    })
    const conDui = taxDueLabel(
      { duiNumber: '2026-C-1', tax: tax('sin-pago', { taxDueDate: null }) },
      TODAY,
    )
    expect(conDui.text).toBe('Sin plazo cargado')
  })

  it('los umbrales espejan los de TaxDueBadge', () => {
    const at = (d: string) =>
      taxDueLabel(
        { duiNumber: 'x', tax: tax('sin-pago', { taxDueDate: d }) },
        TODAY,
      )
    expect(at('2026-09-08')).toMatchObject({
      text: 'Vence hoy',
      tone: 'critico',
    })
    expect(at('2026-09-11')).toMatchObject({
      text: 'Vence en 3 d',
      tone: 'aviso',
    })
    expect(at('2026-09-20')).toMatchObject({
      text: 'Vence en 12 d',
      tone: 'pendiente',
    })
  })
})

describe('customsRowAction — las 6 filas del prototipo', () => {
  const row = (
    duiNumber: string | null,
    status: TaxPaymentStatus,
    taxDueDate: string | null,
  ) => customsRowAction({ duiNumber, tax: tax(status, { taxDueDate }) }, TODAY)

  it('2026-C-105012 · vencida hace 30 d → Registrar pago, primaria', () => {
    expect(row('2026-C-105012', 'sin-pago', '2026-08-09')).toMatchObject({
      kind: 'registrar-pago',
      label: 'Registrar pago',
      primary: true,
      permission: 'expenses',
    })
  })

  it('vence hoy también es Registrar pago', () => {
    expect(row('2026-C-105611', 'sin-pago', TODAY).kind).toBe('registrar-pago')
  })

  it('2026-C-105702 · vence en 3 d → Ver plazos, sin permiso requerido', () => {
    expect(row('2026-C-105702', 'sin-pago', '2026-09-11')).toMatchObject({
      kind: 'ver-plazos',
      primary: false,
      permission: null,
    })
  })

  it('2026-C-104588 · pagada → Cerrar DUI', () => {
    expect(row('2026-C-104588', 'pagado', '2026-07-14')).toMatchObject({
      kind: 'cerrar-dui',
      permission: 'customs',
    })
  })

  it('sin número → Cargar número, aunque el plazo esté vencido', () => {
    expect(row(null, 'sin-pago', '2026-08-09').kind).toBe('cargar-numero')
  })

  it('parcial sigue pidiendo pago: le falta cobertura', () => {
    expect(row('2026-C-105012', 'parcial', '2026-08-09').kind).toBe(
      'registrar-pago',
    )
  })
})

describe('canRunCustomsAction', () => {
  const perms = (customs: boolean, expenses: boolean) => ({
    canWriteCustoms: customs,
    canWriteExpenses: expenses,
  })

  it('un asesor sin permiso de gasto no ve «Registrar pago»', () => {
    const action = customsRowAction(
      { duiNumber: 'x', tax: tax('sin-pago', { taxDueDate: '2026-08-09' }) },
      TODAY,
    )
    expect(canRunCustomsAction(action, perms(true, false))).toBe(false)
    expect(canRunCustomsAction(action, perms(true, true))).toBe(true)
  })

  it('«Ver plazos» sobrevive sin ningún permiso: es navegación', () => {
    const action = customsRowAction(
      { duiNumber: 'x', tax: tax('sin-pago', { taxDueDate: '2026-09-11' }) },
      TODAY,
    )
    expect(canRunCustomsAction(action, perms(false, false))).toBe(true)
  })
})
