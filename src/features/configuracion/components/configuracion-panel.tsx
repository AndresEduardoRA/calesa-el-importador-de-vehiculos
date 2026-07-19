import { Card } from '@/components/ui/ui'
import { SettingsForm } from '@/features/configuracion/components/subs/settings/settings-form'
import { StatesManager } from '@/features/configuracion/components/subs/settings/states-manager'
import { TaxVehicleTypesManager } from '@/features/configuracion/components/subs/settings/tax-vehicle-types-manager'
import { TaxIceBracketsManager } from '@/features/configuracion/components/subs/settings/tax-ice-brackets-manager'
import { TransportRoutesManager } from '@/features/configuracion/components/subs/settings/transport-routes-manager'
import { HelpLinksManager } from '@/features/configuracion/components/subs/settings/help-links-manager'
import {
  updateSettings,
  updateQuoteConstants,
} from '@/features/configuracion/actions/settings-actions'
import {
  createState,
  addTransition,
  removeTransition,
} from '@/features/configuracion/actions/vehicle-state-actions'
import {
  createTaxVehicleType,
  updateTaxVehicleType,
  deleteTaxVehicleType,
  createTaxIceBracket,
  updateTaxIceBracket,
  deleteTaxIceBracket,
} from '@/features/configuracion/actions/tax-actions'
import {
  updateTransportRoute,
  createTransportRate,
  updateTransportRate,
  deleteTransportRate,
} from '@/features/configuracion/actions/transport-actions'
import {
  createGlobalHelpLink,
  updateGlobalHelpLink,
  deleteGlobalHelpLink,
} from '@/features/configuracion/actions/help-links-actions'
import { getConfiguracionPanelData } from '@/features/configuracion/queries/configuracion-panel'
import type { UserRole } from '@/types/database'

export async function ConfiguracionPanel({ role }: { role: UserRole }) {
  const isOwner = role === 'owner'

  const {
    settings,
    vStates,
    vTrans,
    taxVehicleTypes,
    taxIceBrackets,
    transportRoutes,
    helpLinks,
  } = await getConfiguracionPanelData()

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="kicker">Cotizador</h2>
        {settings ? (
          <SettingsForm
            settings={settings}
            action={isOwner ? updateSettings : updateQuoteConstants}
            showOwnerSettings={isOwner}
          />
        ) : (
          <Card className="p-6">
            <p className="text-sm text-(--color-ink-soft)">
              No existe la fila de configuración (app_settings id=1).
            </p>
          </Card>
        )}
      </section>

      {isOwner && (
        <section className="space-y-4">
          <h2 className="kicker">Flujos de estado</h2>
          <div className="grid gap-6 lg:grid-cols-2">
            <StatesManager
              label="Estados de vehículo"
              states={vStates}
              transitions={vTrans}
              onCreate={createState.bind(null)}
              onAddTransition={addTransition.bind(null, 'vehicle')}
              onRemoveTransition={removeTransition.bind(null, 'vehicle')}
            />
          </div>
        </section>
      )}

      <section className="space-y-4">
        <h2 className="kicker">Ayudas del cotizador</h2>
        <div className="grid gap-6 lg:grid-cols-2">
          <TaxVehicleTypesManager
            rows={taxVehicleTypes}
            onCreate={createTaxVehicleType}
            onUpdate={updateTaxVehicleType}
            onDelete={deleteTaxVehicleType}
          />
          <TaxIceBracketsManager
            rows={taxIceBrackets}
            onCreate={createTaxIceBracket}
            onUpdate={updateTaxIceBracket}
            onDelete={deleteTaxIceBracket}
          />
        </div>
        <TransportRoutesManager
          routes={transportRoutes}
          onUpdateRoute={updateTransportRoute}
          onCreateRate={createTransportRate}
          onUpdateRate={updateTransportRate}
          onDeleteRate={deleteTransportRate}
        />
      </section>

      <section className="space-y-4">
        <h2 className="kicker">Links de ayuda</h2>
        <HelpLinksManager
          rows={helpLinks}
          onCreate={createGlobalHelpLink}
          onUpdate={updateGlobalHelpLink}
          onDelete={deleteGlobalHelpLink}
        />
      </section>
    </div>
  )
}
