/** Lo que se ve mientras llegan las cotizaciones del proyecto (streaming). */
export function ProjectQuotesFallback() {
  return (
    <section aria-label="Cotizaciones" aria-busy="true" className="space-y-3">
      <h2 className="m-0 text-lg font-bold">Cotizaciones</h2>
      <div className="card h-16 animate-pulse" />
    </section>
  )
}
