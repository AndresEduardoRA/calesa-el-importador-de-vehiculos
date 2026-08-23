export interface LinePoint {
  /** Etiqueta del eje X («ene 26»). */
  label: string
  value: number
}

/**
 * Línea de **una sola serie** (§2.2.2, métrica #7: throughput mensual).
 *
 * Sin leyenda a propósito: con una serie, el título de la tarjeta la nombra —
 * una caja de leyenda con un solo ítem es ruido. Y sin librería (§2.2.4): son
 * un `polyline` y unos `circle`, no hacen falta escalas de d3 ni brush.
 *
 * Cero JavaScript en el cliente: el tooltip por punto es un `<title>` nativo
 * del SVG, así que el componente renderiza entero en el servidor. Además cada
 * punto va con su valor accesible por texto en la tabla de abajo, de modo que
 * la serie se puede leer sin pasar el mouse y sin distinguir colores.
 */
export function LineChart({
  points,
  formatValue = (v) => String(v),
  emptyLabel = 'Sin datos',
}: {
  points: LinePoint[]
  /**
   * Cómo se escribe un valor. Lo decide quien llama y no la primitiva: un
   * sufijo pegado a secas produce "1 avances", y el plural es problema del
   * dominio, no del gráfico.
   */
  formatValue?: (value: number) => string
  emptyLabel?: string
}) {
  // Se descartan los puntos sin valor finito antes de calcular nada: un NaN
  // suelto se propaga por toda la geometría y el SVG sale con `cy="NaN"`, que
  // el navegador dibuja como un gráfico vacío sin decir por qué.
  const data = points.filter((p) => Number.isFinite(p.value))

  if (data.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-(--color-ink-faint)">
        {emptyLabel}
      </p>
    )
  }

  // Sistema de coordenadas fijo + preserveAspectRatio="none": el SVG escala al
  // ancho del contenedor sin que haya que medirlo en el cliente.
  const W = 300
  const H = 90
  const PAD = 6
  const maxValue = Math.max(...data.map((p) => p.value), 1)
  const stepX = data.length > 1 ? (W - PAD * 2) / (data.length - 1) : 0
  const x = (i: number) => (data.length > 1 ? PAD + i * stepX : W / 2)
  const y = (v: number) => H - PAD - (v / maxValue) * (H - PAD * 2)

  const path = data.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')
  const last = data[data.length - 1]
  const total = data.reduce((acc, p) => acc + p.value, 0)

  // Eje X selectivo: primera, última y una intermedia. Nunca una etiqueta por
  // punto — con 12 meses se pisarían entre sí.
  const tickIndexes = [
    0,
    ...(data.length > 2 ? [Math.floor((data.length - 1) / 2)] : []),
    ...(data.length > 1 ? [data.length - 1] : []),
  ]

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="h-24 w-full"
        role="img"
        aria-label={`Serie de ${data.length} puntos, ${formatValue(total)} en total. Último valor: ${formatValue(last!.value)} en ${last!.label}.`}
      >
        <line
          x1={PAD}
          y1={H - PAD}
          x2={W - PAD}
          y2={H - PAD}
          stroke="var(--viz-grid)"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
        {data.length > 1 && (
          <polyline
            points={path}
            fill="none"
            stroke="var(--viz-series-1)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {data.map((p, i) => (
          <circle
            key={p.label}
            cx={x(i)}
            cy={y(p.value)}
            r={4}
            fill="var(--viz-series-1)"
            // Anillo del color de la superficie: separa los marcadores cuando
            // dos puntos consecutivos quedan casi encimados.
            stroke="var(--color-card-bg)"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          >
            <title>{`${p.label}: ${formatValue(p.value)}`}</title>
          </circle>
        ))}
      </svg>

      <div className="mt-1 flex justify-between text-[11px] text-(--color-ink-faint)">
        {tickIndexes.map((i) => (
          <span key={data[i]!.label}>{data[i]!.label}</span>
        ))}
      </div>

      {/* Rótulo directo del último punto — el dato que importa de una
          tendencia — en vez de un número sobre cada marcador. */}
      <p className="mt-2 text-xs text-(--color-ink-soft)">
        Último ({last!.label}):{' '}
        <span className="tabular font-medium text-(--color-ink)">
          {formatValue(last!.value)}
        </span>
      </p>
    </div>
  )
}
