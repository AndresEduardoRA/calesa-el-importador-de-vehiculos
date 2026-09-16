import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader } from '@/components/ui/ui'
import { ContactosScreen } from '@/features/contactos/components'
import { getEmpresasData } from '@/features/contactos/queries/empresas'
import { getCategoriasData } from '@/features/contactos/queries/categorias'
import {
  createEmpresa,
  deleteEmpresa,
  fetchEmpresaUsage,
  toggleEmpresaVisibility,
  updateEmpresa,
} from '@/features/contactos/actions/empresa-actions'
import {
  createPersona,
  deletePersona,
  fetchPersonas,
  updatePersona,
} from '@/features/contactos/actions/persona-actions'
import {
  createCategoria,
  setCategoriaActive,
} from '@/features/contactos/actions/categoria-actions'

export const dynamic = 'force-dynamic'

export default async function ContactosPage() {
  await requireRole('admin', 'owner')
  const [{ empresas, categorias }, categoriasConCounts] = await Promise.all([
    getEmpresasData(),
    getCategoriasData(),
  ])

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion" label="Configuración" />

      <PageHeader
        kicker="Configuración"
        title="Contactos"
        subtitle="Empresas y personas de logística: navieras, despachantes, talleres, grúas, warehouses y subastas."
      />
      <ContactosScreen
        empresas={empresas}
        categorias={categorias}
        categoriasConCounts={categoriasConCounts}
        onCreate={createEmpresa}
        onUpdate={updateEmpresa}
        onDelete={deleteEmpresa}
        onToggleVisibility={toggleEmpresaVisibility}
        onFetchUsage={fetchEmpresaUsage}
        onFetchPersonas={fetchPersonas}
        onCreatePersona={createPersona}
        onUpdatePersona={updatePersona}
        onDeletePersona={deletePersona}
        onCreateCategoria={createCategoria}
        onSetCategoriaActive={setCategoriaActive}
      />
    </div>
  )
}
