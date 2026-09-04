import { requireRole } from '@/features/auth/lib/auth'
import { PageHeader } from '@/components/ui/ui'
import { EmpresasScreen } from '@/features/contactos/components'
import { getEmpresasData } from '@/features/contactos/queries/empresas'
import {
  createEmpresa,
  deleteEmpresa,
  fetchEmpresaUsage,
  updateEmpresa,
} from '@/features/contactos/actions/empresa-actions'
import {
  createPersona,
  deletePersona,
  fetchPersonas,
  updatePersona,
} from '@/features/contactos/actions/persona-actions'

export const dynamic = 'force-dynamic'

export default async function ContactosPage() {
  await requireRole('admin', 'owner')
  const { empresas, categorias } = await getEmpresasData()

  return (
    <div className="section space-y-8">
      <PageHeader
        kicker="Configuración"
        title="Contactos"
        subtitle="Empresas y personas de logística: navieras, despachantes, talleres, grúas, warehouses y subastas."
      />
      <EmpresasScreen
        empresas={empresas}
        categorias={categorias}
        onCreate={createEmpresa}
        onUpdate={updateEmpresa}
        onDelete={deleteEmpresa}
        onFetchUsage={fetchEmpresaUsage}
        onFetchPersonas={fetchPersonas}
        onCreatePersona={createPersona}
        onUpdatePersona={updatePersona}
        onDeletePersona={deletePersona}
      />
    </div>
  )
}
