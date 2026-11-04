import type { QuoteExportData } from '../../quote-export'

/**
 * Las tarjetas de exportación que entran en la imagen, una debajo de la otra (la primera arriba): una sola
 * cotización, o las dos de una pareja (docs/dealer-pareja.md §7). Es lo que se rasteriza —el nodo visible para
 * descargar y el de fuera de pantalla para copiar—, así que los dos caminos llevan siempre lo mismo.
 *
 * Con una sola tarjeta el árbol es el de siempre (sin separación ni fondo propio). Con varias, el fondo blanco y
 * el hueco evitan que el PNG salga con franjas transparentes entre una y otra.
 */
export function ExportCards({
  ExportTemplate,
  exports,
  logoUrl,
}: {
  ExportTemplate: React.ComponentType<{ data: QuoteExportData }>
  exports: readonly QuoteExportData[]
  logoUrl: string | null
}) {
  return (
    <div
      data-share-export=""
      className={
        exports.length > 1 ? 'flex flex-col gap-3 bg-white' : undefined
      }
    >
      {exports.map((data) => (
        <div key={data.quoteId} data-share-card="">
          <ExportTemplate data={{ ...data, logoUrl }} />
        </div>
      ))}
    </div>
  )
}
