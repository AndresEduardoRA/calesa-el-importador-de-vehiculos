import { redirect } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader } from '@/components/ui/ui'
import { RolesAdmin } from '@/features/configuracion/components/roles'
import { getRolesAdminData } from '@/features/configuracion/queries/roles'
import {
  createRole,
  updateRole,
  deleteRole,
  setRolePermissions,
} from '@/features/configuracion/actions/role-actions'

export const dynamic = 'force-dynamic'

/**
 * Roles y permisos. **Ruta propia** y no una sección más del modal de
 * configuración: la matriz es un editor con estado sin guardar, modales
 * propios (alta, edición, confirmaciones) y una lista que se navega. Meterla
 * dentro del `Modal size="full"` que hoy monta `ConfiguracionPanel` significaba
 * anidar modales sobre un contenedor que se cierra con Escape o con un clic
 * en el backdrop —llevándose los cambios pendientes—, sin URL a la que volver
 * y sin un punto donde negar el acceso antes de renderizar. El resto de
 * `configuracion` sigue donde está; esta pantalla es la excepción justificada.
 *
 * El gate se resuelve con `getEffectivePermissions()` —la puerta única de la
 * Fase 3— y **nunca comparando `role`**. Con el seed vigente eso significa que
 * hoy solo el dueño la ve: `rbac.role.read` está sembrada únicamente en
 * `owner`. El día que se le dé esa clave a alguien más, la pantalla aparece
 * sola, sin tocar este archivo.
 *
 * ⚠ Es la perspectiva la que decide si la pantalla se ve (un dueño simulando
 * "asesor" no la ve, como toda la app). Lo que la pantalla deshabilita adentro
 * se decide con los permisos REALES, que es lo que aplican las RPC. Ver
 * `getRolesAdminData()`.
 */
export default async function RolesPage() {
  await requireProfile()

  const can = await getEffectivePermissions()
  if (!can.has('rbac.role.read')) {
    redirect('/dashboard')
  }

  const data = await getRolesAdminData()

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion" label="Configuración" />

      <PageHeader
        kicker="Configuración"
        title="Roles y permisos"
        subtitle="Un rol es un conjunto de permisos. Se crean, se les marcan capacidades y se le asignan a las personas desde Usuarios — sin tocar la base de datos."
      />

      <RolesAdmin
        data={data}
        canWrite={can.has('rbac.role.write')}
        onCreate={createRole}
        onUpdate={updateRole}
        onDelete={deleteRole}
        onSetPermissions={setRolePermissions}
      />
    </div>
  )
}
