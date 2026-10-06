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
  deleteCategoria,
  setCategoriaActive,
  setCategoriaPurpose,
  updateCategoria,
} from '@/features/contactos/actions/categoria-actions'

export const dynamic = 'force-dynamic'

export default async function ContactosPage() {
  const profile = await requireRole('admin', 'owner')
  const [{ empresas, categorias }, categoriasConCounts] = await Promise.all([
    getEmpresasData(),
    getCategoriasData(),
  ])
  // Hoy siempre `true`: `requireRole` de arriba ya exige admin/owner, y la
  // RLS de `contact_categories` es la misma política para los dos (FOR ALL,
  // simétrica) — no hay hoy ningún visitante que llegue a esta pantalla sin
  // poder editarla. Se deriva igual, explícito, para que el día que una RBAC
  // más granular toque contactos sea un cambio acá, no en el componente.
  const canEditCategorias = profile.role === 'admin' || profile.role === 'owner'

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
        canEditCategorias={canEditCategorias}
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
        onUpdateCategoria={updateCategoria}
        onDeleteCategoria={deleteCategoria}
        onSetCategoriaActive={setCategoriaActive}
        onSetCategoriaPurpose={setCategoriaPurpose}
      />
    </div>
  )
}
