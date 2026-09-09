import { InfoModalButton } from './info-modal-button'
import { OwnerCommittedCard } from './owner-committed-card'
import { OwnerCommittedDetail } from './owner-committed-detail'
import { OwnerMarginsDetail } from './owner-margins-detail'
import { OwnerMonthMargins } from './owner-month-margins'
import { SectionDrawer, SectionDrawerButton } from './section-drawer'
import { monthLabel } from '../lib/bolivia-month'
import type { OwnerCommittedMoney } from '../queries/owner-committed'
import type { OwnerMarginsData } from '../queries/owner-margins'

/**
 * Los dos bloques propios del dueño: cerrados del mes y plata comprometida.
 * Van en un contenedor flex (`flex:1 1 …`) en vez de columnas de grid fijas,
 * para reflowear sin scroll horizontal en pantallas angostas.
 *
 * **Los dos ya tienen página propia: `/finanzas`.** Hasta que existió, el
 * detalle ampliado vivía únicamente dentro del drawer porque no había listado
 * de ventas ni de gastos en la app. Ahora sí lo hay, y los drawers llevan pie
 * hacia allá en vez de ser el único lugar donde el desglose existe: la cifra de
 * un vistazo se queda acá —es el inicio del dueño y su titular lidera con la
 * plata— y el detalle tiene un solo dueño. Cambiar el número de esta sección
 * sigue siendo cambiar `getOwnerMargins`/`getOwnerCommittedMoney`, que son las
 * **mismas** funciones que consume `/finanzas`: no hay dos definiciones que
 * puedan derivar, solo dos superficies que muestran una.
 */
export function FinanceCards({
  margins,
  committed,
}: {
  margins: OwnerMarginsData
  committed: OwnerCommittedMoney
}) {
  if (!margins.hasMarginAccess && !committed.hasAccess) {
    return null
  }

  const label = monthLabel(margins.month)

  return (
    <div className="flex flex-wrap gap-4">
      {margins.hasMarginAccess && (
        <div className="min-w-0 flex-[2_1_480px] lg:h-[380px]">
          <OwnerMonthMargins
            fill
            rows={margins.rows}
            month={margins.month}
            totalMarginUsd={margins.totalMarginUsd}
            rowsWithoutPrice={margins.rowsWithoutPrice}
            truncated={margins.truncated}
            headerAction={
              <>
                <InfoModalButton
                  label="Cerrados del mes"
                  subtitle="Ganancia y margen no son lo mismo"
                  paragraphs={[
                    'La tabla muestra los vehículos con venta registrada en el mes en curso, con su cotizado, costo real y dos números que responden preguntas distintas.',
                  ]}
                  bullets={[
                    {
                      k: 'Desviación presupuestaria',
                      v: 'Cotizado − costo real. ¿Nos pasamos del presupuesto que se le cotizó al cliente?',
                    },
                    {
                      k: 'Ganancia',
                      v: 'Precio de venta − costo real. Es lo que quedó. Se muestra "Sin venta registrada" en vez de $0 cuando todavía no hay venta cargada — un cero se leería como "no ganamos nada".',
                    },
                    {
                      k: 'Costo real',
                      v: 'Todos los gastos cargados al vehículo, externos e internos.',
                    },
                  ]}
                />
                <SectionDrawerButton
                  id="margenes"
                  label="Ver los cerrados del mes"
                />
              </>
            }
          />
        </div>
      )}

      {committed.hasAccess && (
        <div className="min-w-0 flex-[1_1_320px] lg:h-[380px]">
          <OwnerCommittedCard
            fill
            data={committed}
            headerAction={
              <>
                <InfoModalButton
                  label="Plata comprometida"
                  subtitle="Es un proxy, no un número contable"
                  paragraphs={[
                    'Suma los gastos ya registrados en vehículos que todavía no tienen una venta cargada en el sistema.',
                  ]}
                  bullets={[
                    {
                      k: 'No descuenta pagos',
                      v: 'Los pagos recibidos de clientes no se restan de este total.',
                    },
                    {
                      k: 'Son gastos hechos',
                      v: 'No incluye compromisos futuros ni presupuestos abiertos.',
                    },
                    {
                      k: '"Sin venta"',
                      v: 'Significa que no hay venta cargada en el sistema, no necesariamente que el vehículo no se vendió.',
                    },
                  ]}
                />
                <SectionDrawerButton
                  id="comprometida"
                  label="Ver la plata comprometida"
                />
              </>
            }
          />
        </div>
      )}

      {margins.hasMarginAccess && (
        <SectionDrawer
          id="margenes"
          title={`Cerrados de ${label}`}
          href="/finanzas"
        >
          <OwnerMarginsDetail
            rows={margins.rows}
            label={label}
            totalMarginUsd={margins.totalMarginUsd}
            rowsWithoutPrice={margins.rowsWithoutPrice}
            truncated={margins.truncated}
          />
        </SectionDrawer>
      )}

      {committed.hasAccess && (
        <SectionDrawer
          id="comprometida"
          title="Plata comprometida"
          size="xl"
          href="/finanzas?panel=comprometida"
        >
          <OwnerCommittedDetail data={committed} />
        </SectionDrawer>
      )}
    </div>
  )
}
