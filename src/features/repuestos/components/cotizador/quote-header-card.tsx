import { QuoteFact } from './quote-fact'
import { QUOTE_ORIGIN_LABEL } from '../../quote/lib/quote-vehicle'
import type { QuoteProjectContext } from '../../types'

/**
 * El encabezado de la planilla «REPUESTO <vehículo>.xlsx»: año, marca, modelo y versión
 * del vehículo, su VIN y el origen de las piezas (bodega EEUU). Si el vehículo no se puede
 * leer (externo, en la papelera) no hay año ni marca estructurados: se muestra su nombre
 * tal como lo guardó el proyecto, sin inventar las partes.
 */
export function QuoteHeaderCard({ project }: { project: QuoteProjectContext }) {
  const { header, vehicle } = project
  const structured =
    header.year != null ||
    header.brand != null ||
    header.model != null ||
    header.version != null

  return (
    <section
      aria-label="Vehículo de la cotización"
      data-testid="quote-header"
      className="card p-4"
    >
      <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        {structured ? (
          <>
            <QuoteFact label="Año" value={header.year} />
            <QuoteFact label="Marca" value={header.brand} />
            <QuoteFact label="Modelo" value={header.model} />
            <QuoteFact label="Versión" value={header.version} />
          </>
        ) : (
          <div className="col-span-2 sm:col-span-4">
            <QuoteFact label="Vehículo" value={vehicle.label} />
          </div>
        )}
        <QuoteFact label="VIN" value={vehicle.vin} mono />
        <QuoteFact label="Origen" value={QUOTE_ORIGIN_LABEL} />
        <QuoteFact label="Cliente" value={project.clientName} />
      </dl>
    </section>
  )
}
