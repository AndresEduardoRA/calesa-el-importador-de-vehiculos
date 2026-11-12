import { roundCardLine } from '@/features/cotizaciones/lib/card-lines'
import type {
  TextInterpolationFormat,
  ValueFormat,
} from '@/features/share/quote-card-definition'

/** La línea redondeada con la regla única de `card-lines` (la misma que usan los
 * motores para armar el total), en en-US — igual que las tres tarjetas legadas. */
export function formatInteger(v: number): string {
  return roundCardLine(v).toLocaleString('en-US')
}

/** 2 decimales fijos, en-US — igual que `fmtRate` de la tarjeta Oficina. */
export function formatRateNumber(v: number): string {
  return v.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

/** Los 5 formatos de una celda `{ kind: 'value' }` (docs/plantillas-cotizacion.md §3.1). */
export function formatCellValue(
  value: number,
  format: ValueFormat,
  hideCurrency: boolean,
): string {
  switch (format) {
    case 'usd-suffix':
      return hideCurrency ? formatInteger(value) : `${formatInteger(value)} $`
    case 'usd-prefix':
      return hideCurrency ? formatInteger(value) : `$${formatInteger(value)}`
    case 'bob-prefix':
      return hideCurrency ? formatInteger(value) : `Bs${formatInteger(value)}`
    case 'rate':
      return formatRateNumber(value)
    case 'integer':
      return formatInteger(value)
  }
}

/** Los 4 formatos cerrados de `{{variable|formato}}` dentro de un texto. */
export function formatInlineValue(
  value: number,
  format: TextInterpolationFormat,
  hideCurrency: boolean,
): string {
  switch (format) {
    case 'int':
      return formatInteger(value)
    case 'pct0':
      return (value * 100).toFixed(0)
    case 'rate':
      return formatRateNumber(value)
    case 'usd':
      return hideCurrency ? formatInteger(value) : `$${formatInteger(value)}`
  }
}
