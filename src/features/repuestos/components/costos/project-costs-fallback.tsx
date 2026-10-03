/**
 * Lo que se ve mientras llegan los costos (`ProjectCostsLoader` va en un
 * `<Suspense>`): el título de la sección y un aviso, para que el resto de la
 * página no salte cuando llegue.
 */
export function ProjectCostsFallback() {
  return (
    <section
      aria-busy="true"
      aria-label="Compras y pagos"
      className="space-y-4"
    >
      <h2 className="m-0 text-lg font-bold">Compras y pagos</h2>
      <p className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-6 text-center text-[12.5px] text-(--color-ink-soft)">
        Cargando compras, pagos y margen…
      </p>
    </section>
  )
}
