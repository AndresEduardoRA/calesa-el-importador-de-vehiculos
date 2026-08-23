import { cn } from '@/lib/utils'

/**
 * Aprobados/esperados de documentación (§2.4.5), en texto + barra fina.
 *
 * **Medidor único** del dato: lo comparten la columna de la lista de
 * logística, el tab Resumen del drawer y el header de
 * `DocumentChecklistPanel` (que vive en `vehiculos` y antes dibujaba su propia
 * barra con otra tipografía y otro texto vacío). Vive en `@/components/ui`
 * justamente porque lo consumen dos features.
 *
 * El texto es siempre el portador principal del dato — la barra es refuerzo
 * visual, nunca la única señal (mismo criterio que `LogisticsStepRow`: forma +
 * color, nunca solo color).
 *
 * Dos densidades, un solo archivo:
 *
 *  · `inline` — celda de tabla y fila del drawer. `3/7` compacto, barra de
 *    12 px, y el mismo "—" que usa el resto de columnas sin dato cuando no hay
 *    nada esperado. Dibujar una barra 0/0 sería afirmar un cero que no existe.
 *  · `header` — encabezado de una sección. `3 de 7`, barra de 28 px, y la
 *    frase explícita cuando no hay nada esperado: en un header hay lugar para
 *    decir por qué está vacío, y "—" ahí se leería como un panel roto.
 *
 * `expected === 0` no significa siempre lo mismo: puede ser que la fase actual
 * no pida documentos, o que el vehículo no esté en ninguna fase logística
 * (`computeDocumentProgress` devuelve `0/0` para "Reservado", "Entregado"…).
 * `emptyLabel` deja que la superficie diga cuál de las dos cosas es.
 */
export function DocumentsProgressMeter({
  approved,
  expected,
  variant = 'inline',
  emptyLabel,
  className,
}: {
  approved: number
  expected: number
  variant?: 'inline' | 'header'
  emptyLabel?: string
  className?: string
}) {
  if (expected === 0) {
    return variant === 'header' ? (
      <span className={cn('text-sm text-(--color-ink-faint)', className)}>
        {emptyLabel ?? 'Sin documentos esperados todavía'}
      </span>
    ) : (
      <span className={cn('text-(--color-ink-faint)', className)}>—</span>
    )
  }

  const pct = Math.round((approved / expected) * 100)
  const isHeader = variant === 'header'

  return (
    <div
      className={cn(
        'flex items-center',
        isHeader ? 'gap-2 text-sm' : 'gap-1.5',
        className,
      )}
    >
      <span
        className={cn('font-medium tabular-nums', isHeader ? '' : 'text-xs')}
      >
        {isHeader ? `${approved} de ${expected}` : `${approved}/${expected}`}
      </span>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className={cn(
          'shrink-0 overflow-hidden rounded-full bg-(--color-line)',
          isHeader ? 'h-1.5 w-28' : 'h-1 w-12',
        )}
      >
        <div
          className="h-full rounded-full bg-(--color-pine)"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
