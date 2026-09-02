import Link from 'next/link'
import { Card } from '@/components/ui/ui'
import { RegistrationToggle } from '@/features/configuracion/components/subs/settings/registration-toggle'
import { VisitedTtlForm } from '@/features/configuracion/components/subs/settings/visited-ttl-form'
import { CompanyInfoForm } from '@/features/configuracion/components/subs/settings/company-info-form'
import { StatesManager } from '@/features/configuracion/components/subs/settings/states-manager'
import { HelpLinksManager } from '@/features/configuracion/components/subs/settings/help-links-manager'
import {
  createState,
  addTransition,
  removeTransition,
} from '@/features/configuracion/actions/vehicle-state-actions'
import {
  createGlobalHelpLink,
  updateGlobalHelpLink,
  deleteGlobalHelpLink,
} from '@/features/configuracion/actions/help-links-actions'
import {
  saveFormulaDraft,
  publishFormulaDraft,
  revertFormulaVersion,
} from '@/features/configuracion/actions/formula-actions'
import { quoteRates } from '@/features/configuracion/lib/quote-formula'
import { getConfiguracionPanelData } from '@/features/configuracion/queries/configuracion-panel'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { FormulasAdmin } from '@/features/cotizaciones/components/formulas'
import { getFormulaVersionHistory } from '@/features/cotizaciones/queries/formula-versions'
import type { UserRole } from '@/types/database'

export async function ConfiguracionPanel({ role }: { role: UserRole }) {
  const isOwner = role === 'owner'
  const isAdminOrOwner = role === 'admin' || role === 'owner'

  const [
    { settings, vStates, vTrans, helpLinks },
    can,
    usaHistory,
    chinaHistory,
    officeHistory,
  ] = await Promise.all([
    getConfiguracionPanelData(),
    getEffectivePermissions(),
    getFormulaVersionHistory('usa'),
    getFormulaVersionHistory('china'),
    getFormulaVersionHistory('office'),
  ])

  const rates = settings ? quoteRates(settings) : null

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="kicker">Cotizador</h2>
        <Card className="p-6">
          <p className="text-sm text-(--color-ink-soft)">
            Los valores por defecto del cotizador (impuestos, costos, tipo de
            cambio) y sus tablas de ayuda se editan desde el propio cotizador,
            en la celda o el modal de ayuda de cada valor. Busca el ⚙ junto a
            cada celda.
          </p>
          <Link
            href="/cotizaciones/nuevo"
            className="btn btn-secondary btn-sm mt-3"
          >
            Ir al cotizador
          </Link>
        </Card>
      </section>

      {/* Antes tenía ruta propia (`/cotizaciones/formulas`, movida el
          2026-09-01). El gate real siempre fue admin/owner — el mismo par
          que ya exige esta página entera — así que no hace falta un gate
          extra acá. */}
      <section className="space-y-4">
        <h2 className="kicker">Fórmulas de cotización</h2>
        <p className="text-sm text-(--color-ink-soft)">
          Historial, borrador y publicación de los parámetros de cálculo
          versionados, por origen (USA / China / Oficina). Cada versión queda
          archivada, nunca se borra.
        </p>
        <FormulasAdmin
          history={{
            usa: usaHistory,
            china: chinaHistory,
            office: officeHistory,
          }}
          rates={rates}
          onSaveDraft={saveFormulaDraft}
          onPublish={publishFormulaDraft}
          onRevert={revertFormulaVersion}
        />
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

      {/* Owner-only igual que el resto de lo que escribe `app_settings`: su
          policy de UPDATE es `get_my_role() = 'owner'`, así que mostrárselo a
          un admin sería ofrecerle un formulario que la RLS va a rechazar. */}
      {isOwner && settings && (
        <section className="space-y-4">
          <h2 className="kicker">Datos del negocio</h2>
          <CompanyInfoForm settings={settings} />
        </section>
      )}

      {isOwner && settings && (
        <section className="space-y-4">
          <h2 className="kicker">Acceso</h2>
          <RegistrationToggle open={settings.registration_open} />
        </section>
      )}

      {/* Admin también, no sólo owner: el RPC `update_visited_ttl` deja
          pasar a ambos roles — a diferencia de `RegistrationToggle`/
          `CompanyInfoForm`, que escriben directo a `app_settings` y quedan
          atados a su RLS de sólo `owner`. */}
      {isAdminOrOwner && settings && (
        <section className="space-y-4">
          <h2 className="kicker">Historial de &quot;visto&quot;</h2>
          <VisitedTtlForm hours={settings.visited_ttl_hours} />
        </section>
      )}

      {/* La pantalla vive en su propia ruta —la matriz no entra cómoda en un
          modal—, pero se anuncia acá, que es donde vive la configuración
          global. El gate es por clave, nunca por rol. */}
      {can.has('rbac.role.read') && (
        <section className="space-y-4">
          <h2 className="kicker">Roles y permisos</h2>
          <Card className="p-6">
            <p className="text-sm text-(--color-ink-soft)">
              Crear roles, marcarles permisos y asignárselos a las personas.
              Vive en su propia pantalla porque la matriz de permisos es un
              editor con cambios pendientes.
            </p>
            <Link
              href="/configuracion/roles"
              className="btn btn-secondary btn-sm mt-3"
            >
              Ir a roles y permisos
            </Link>
          </Card>
        </section>
      )}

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
