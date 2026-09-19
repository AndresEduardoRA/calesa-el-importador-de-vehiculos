import { useState } from 'react'
import {
  addressKey,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type {
  CellStyle,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { Row, Section } from './content-section'
import { roleUsageAddresses } from './usage-counts'

const WRAP_LABEL: Record<'unset' | 'true' | 'false', string> = {
  unset: 'sin fijar',
  true: 'ajusta',
  false: 'no ajusta',
}

function wrapKey(style: CellStyle): 'unset' | 'true' | 'false' {
  return style.wrap === undefined ? 'unset' : style.wrap ? 'true' : 'false'
}

/** §4.c, fila `role`: fondo, texto, tamaño, peso, alineación, ajuste de
 *  línea y cuántas celdas lo usan. "Clic recorre" (§4.c): cada clic
 *  selecciona la siguiente celda que lo usa. */
export function RoleInspector({
  definition,
  styleId,
  style,
  onSelect,
}: {
  definition: QuoteCardDefinition
  styleId: string
  style: CellStyle
  onSelect: (address: NodeAddress) => void
}) {
  const usages = roleUsageAddresses(definition, styleId)
  const [cursor, setCursor] = useState(0)

  function goToNextUsage() {
    if (usages.length === 0) {
      return
    }
    const next = usages[cursor % usages.length]!
    onSelect(next)
    setCursor((c) => (c + 1) % usages.length)
  }

  return (
    <div className="space-y-3">
      <Section title="Estilo">
        <Row label="Fondo" value={style.bg} mono />
        <Row label="Texto" value={style.fg} mono />
        <Row label="Tamaño" value={`${style.fontSize}px`} mono />
        <Row label="Peso" value={String(style.fontWeight)} mono />
        <Row label="Alineación" value={style.align} mono />
        <Row label="Ajuste de línea" value={WRAP_LABEL[wrapKey(style)]} />
        {style.tabularNums && <Row label="Números tabulares" value="sí" />}
        {style.letterSpacing != null && (
          <Row label="Espaciado de letras" value={style.letterSpacing} mono />
        )}
      </Section>
      <button
        type="button"
        onClick={goToNextUsage}
        disabled={usages.length === 0}
        className="btn btn-ghost btn-sm disabled:opacity-40"
      >
        Lo usan {usages.length} celda{usages.length === 1 ? '' : 's'} — ir a la
        siguiente
      </button>
      {usages.length > 0 && (
        <ul className="max-h-32 space-y-0.5 overflow-y-auto text-[11px] text-(--color-ink-faint)">
          {usages.map((a) => (
            <li key={addressKey(a)}>{addressKey(a)}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
