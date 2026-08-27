import { PackageOpen } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'

/**
 * Oficina no tiene NINGÚN parámetro versionable — cero, no «pocos». Una venta
 * en plaza no importa nada: no hay FOB, ni flete, ni CIF, ni impuestos de
 * importación, ni póliza. Mismo hecho que ya explica el docblock de
 * `build-quote-office.ts`. Por eso este tab no tiene editor ni botón de
 * publicar — no es que falte, es que no hay nada que congelar.
 */
export function OfficeEmptyState() {
  return (
    <EmptyState
      icon={<PackageOpen size={28} />}
      title="Oficina no tiene fórmula"
      description="Una venta en plaza es un precio acordado con el cliente y una rebaja opcional, sin FOB, flete, CIF ni impuestos de importación que congelar. Su versión v1 existe sólo para que el modelo sea simétrico entre los tres orígenes, con params vacío."
    />
  )
}
