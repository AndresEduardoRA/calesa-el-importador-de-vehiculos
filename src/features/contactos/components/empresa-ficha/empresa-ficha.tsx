import { FichaHeader } from './ficha-header'
import { ContactoBar } from './contacto-bar'
import { EncargadosPanel } from './encargados-panel'
import { DondeAparecePanel } from './donde-aparece-panel'
import type { EmpresaUsageResult } from '@/features/contactos/actions/empresa-actions'
import type { PersonaActionResult } from '@/features/contactos/actions/persona-actions'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'

export function EmpresaFicha({
  empresa,
  categorias,
  onEdit,
  onToggleVisibility,
  onDelete,
  onFetchUsage,
  onCreatePersona,
  onUpdatePersona,
}: {
  empresa: EmpresaWithCategories
  categorias: ContactCategory[]
  onEdit: () => void
  onToggleVisibility: () => void
  onDelete: () => void
  onFetchUsage: (companyId: string) => Promise<EmpresaUsageResult>
  onCreatePersona: (
    companyId: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onUpdatePersona: (
    id: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
}) {
  return (
    <div className="card overflow-hidden">
      <FichaHeader
        empresa={empresa}
        categorias={categorias}
        onEdit={onEdit}
        onToggleVisibility={onToggleVisibility}
        onDelete={onDelete}
      />
      <ContactoBar empresa={empresa} categorias={categorias} />
      {/* `md:`, no `sm:`: es el breakpoint que ya usa la pantalla
          (`useMediaQuery('(max-width: 767px)')` en `empresas-screen.tsx`) para
          decidir lista+ficha vs. apilado — no uno nuevo. En el orden del DOM
          ya queda encargados → dónde aparece → nota interna al apilarse. */}
      <div className="grid grid-cols-1 md:grid-cols-2">
        <EncargadosPanel
          empresa={empresa}
          onCreatePersona={onCreatePersona}
          onUpdatePersona={onUpdatePersona}
        />
        <DondeAparecePanel
          companyId={empresa.id}
          notes={empresa.notes}
          onFetchUsage={onFetchUsage}
        />
      </div>
    </div>
  )
}
