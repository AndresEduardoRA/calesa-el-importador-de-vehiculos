'use client'

import { AlertTriangle, CircleAlert } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { CardTemplateColumnsPanel } from './card-template-columns-panel'
import { FixedRowsPanel } from './card-template-fixed-rows-panel'
import { CardTemplateGroupsPanel } from './card-template-groups-panel'
import { CardTemplateTotalsPanel } from './card-template-totals-panel'
import { CardTemplatePalettePanel } from './card-template-palette-panel'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'
import type { CardDefinitionValidation } from '@/features/cotizaciones/lib/card-template-validate'

/**
 * El formulario completo: columnas → encabezado → grupos de pago → totales →
 * pie → colores. El panel de validación de arriba es el único lugar donde el
 * hueco de una grilla se hace visible con nombre y apellido (fila + columna,
 * enunciado) — cada mutación de este editor es intencionalmente "tonta"
 * (no intenta adivinar cómo tapar un hueco); la validación es la red.
 */
export function CardTemplateEditor({
  definition,
  variables,
  validation,
  onChange,
}: {
  definition: QuoteCardDefinition
  variables: Record<string, CardVariableMeta>
  validation: CardDefinitionValidation
  onChange: (next: QuoteCardDefinition) => void
}) {
  return (
    <div className="space-y-4">
      {validation.errors.length > 0 && (
        <Card className="space-y-1.5 border-(--color-rust) p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-(--color-rust)">
            <AlertTriangle size={15} />
            {validation.errors.length}{' '}
            {validation.errors.length === 1
              ? 'error bloquea'
              : 'errores bloquean'}{' '}
            guardar y publicar
          </p>
          <ul className="list-inside list-disc space-y-0.5 text-xs text-(--color-rust)">
            {validation.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </Card>
      )}
      {validation.warnings.length > 0 && (
        <Card className="space-y-1.5 border-(--color-amber) p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-(--viz-status-warn)">
            <CircleAlert size={15} />
            {validation.warnings.length} aviso
            {validation.warnings.length === 1 ? '' : 's'} — no bloquean
          </p>
          <ul className="list-inside list-disc space-y-0.5 text-xs text-(--color-ink-soft)">
            {validation.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </Card>
      )}

      <CardTemplateColumnsPanel definition={definition} onChange={onChange} />

      <FixedRowsPanel
        title="Encabezado"
        description="Fecha/categoría/asesor y el título con las cabeceras de tipo de cambio y plazos."
        definition={definition}
        rows={definition.header}
        variables={variables}
        onChange={(header) => onChange({ ...definition, header })}
      />

      <CardTemplateGroupsPanel
        definition={definition}
        variables={variables}
        onChange={onChange}
      />

      <CardTemplateTotalsPanel
        definition={definition}
        variables={variables}
        onChange={onChange}
      />

      <FixedRowsPanel
        title="Pie"
        description="El disclaimer referencial y filas opcionales como la garantía de USA."
        definition={definition}
        rows={definition.footer}
        variables={variables}
        onChange={(footer) => onChange({ ...definition, footer })}
      />

      <CardTemplatePalettePanel definition={definition} onChange={onChange} />
    </div>
  )
}
