'use client'

import { Pencil, Trash2 } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import type { EmpresaUsageResult } from '@/features/contactos/actions/empresa-actions'
import type {
  PersonaActionResult,
  PersonasListResult,
} from '@/features/contactos/actions/persona-actions'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'
import { EmpresaDrawerBody } from './empresa-drawer-body'

export function EmpresaDrawer({
  empresa,
  categorias,
  onClose,
  onEdit,
  onDelete,
  onFetchUsage,
  onFetchPersonas,
  onCreatePersona,
  onUpdatePersona,
  onDeletePersona,
}: {
  empresa: EmpresaWithCategories | null
  categorias: ContactCategory[]
  onClose: () => void
  onEdit: (empresa: EmpresaWithCategories) => void
  onDelete: (empresa: EmpresaWithCategories) => void
  onFetchUsage: (companyId: string) => Promise<EmpresaUsageResult>
  onFetchPersonas: (companyId: string) => Promise<PersonasListResult>
  onCreatePersona: (
    companyId: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onUpdatePersona: (
    id: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onDeletePersona: (id: string) => Promise<PersonaActionResult>
}) {
  return (
    <Drawer
      open={empresa != null}
      onClose={onClose}
      title={empresa?.name ?? ''}
      size="md"
      headerExtra={
        empresa &&
        (empresa.visibility === 'shared' ? (
          <span className="badge badge-pine">Compartido</span>
        ) : (
          <span className="badge">Privado</span>
        ))
      }
      footer={
        empresa && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEdit(empresa)}
              className="btn btn-copper btn-sm flex-1 justify-center"
            >
              <Pencil size={14} /> Editar empresa
            </button>
            <button
              type="button"
              onClick={() => onDelete(empresa)}
              className="btn btn-ghost btn-sm text-(--color-rust)"
              aria-label="Eliminar empresa"
            >
              <Trash2 size={14} />
            </button>
          </div>
        )
      }
    >
      {empresa && (
        <EmpresaDrawerBody
          empresa={empresa}
          categorias={categorias}
          onFetchUsage={onFetchUsage}
          onFetchPersonas={onFetchPersonas}
          onCreatePersona={onCreatePersona}
          onUpdatePersona={onUpdatePersona}
          onDeletePersona={onDeletePersona}
        />
      )}
    </Drawer>
  )
}
