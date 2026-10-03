import { QuoteFact } from './quote-fact'
import { quoteOriginLabel } from '../../quote/lib/quote-vehicle'
import type { QuoteProjectContext, QuoteWarehouseOptions } from '../../types'

/** La bodega de origen de la cotización y, si se puede editar, con qué se cambia. */
export interface QuoteWarehouseField extends QuoteWarehouseOptions {
  /** La empresa elegida; `null` = sin elegir. */
  value: string | null
  /** `null` = de sólo lectura (una aceptada, descartada o sin permiso de cotizar). */
  onChange: ((id: string | null) => void) | null
}

/**
 * El encabezado de la planilla «REPUESTO <vehículo>.xlsx»: año, marca, modelo y versión
 * del vehículo, su VIN y el origen de las piezas (la bodega de EEUU elegida, en mayúsculas
 * como en la planilla: «MIAMI»). Si el vehículo no se puede leer (externo, en la papelera)
 * no hay año ni marca estructurados: se muestra su nombre tal como lo guardó el proyecto,
 * sin inventar las partes.
 */
export function QuoteHeaderCard({
  project,
  warehouse,
}: {
  project: QuoteProjectContext
  warehouse: QuoteWarehouseField
}) {
  const { header, vehicle } = project
  const structured =
    header.year != null ||
    header.brand != null ||
    header.model != null ||
    header.version != null
  const chosen =
    warehouse.options.find((o) => o.value === warehouse.value)?.label ?? null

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
        {warehouse.onChange ? (
          <QuoteOriginSelect
            warehouse={warehouse}
            onChange={warehouse.onChange}
          />
        ) : (
          <QuoteFact
            label="Origen"
            value={quoteOriginLabel(chosen)}
            testId="quote-origin"
          />
        )}
        <QuoteFact label="Cliente" value={project.clientName} />
      </dl>
    </section>
  )
}

/** El origen mientras la cotización se edita: un selector con las bodegas de Contactos. */
function QuoteOriginSelect({
  warehouse,
  onChange,
}: {
  warehouse: QuoteWarehouseField
  onChange: (id: string | null) => void
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[10.5px] font-medium tracking-[0.08em] uppercase text-(--color-ink-faint)">
        <label htmlFor="quote-origin-select">Origen</label>
      </dt>
      <dd className="m-0 mt-0.5">
        <select
          id="quote-origin-select"
          data-testid="quote-origin"
          className="input h-8 w-full max-w-[14rem] py-0 text-[13px]"
          value={warehouse.value ?? ''}
          onChange={(e) =>
            onChange(e.target.value === '' ? null : e.target.value)
          }
        >
          <option value="">Sin elegir</option>
          {warehouse.options.map((o) => (
            <option key={o.value} value={o.value}>
              {quoteOriginLabel(o.label)}
            </option>
          ))}
        </select>
        {!warehouse.hasMarkedCategory && (
          <p
            role="note"
            data-testid="quote-origin-notice"
            className="m-0 mt-1 text-[11px] text-(--color-ink-faint)"
          >
            Marcá qué categoría son las bodegas de EEUU en Contactos.
          </p>
        )}
      </dd>
    </div>
  )
}
