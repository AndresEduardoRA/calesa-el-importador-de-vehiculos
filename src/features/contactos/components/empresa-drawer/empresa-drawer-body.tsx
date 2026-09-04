'use client'

import { FileText, Info, Users } from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import type { EmpresaUsageResult } from '@/features/contactos/actions/empresa-actions'
import type {
  PersonaActionResult,
  PersonasListResult,
} from '@/features/contactos/actions/persona-actions'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'
import { DatosTab } from './datos-tab'
import { UsadoEnTab } from './usado-en-tab'
import { PersonasTab } from './personas-tab'

export function EmpresaDrawerBody({
  empresa,
  categorias,
  onFetchUsage,
  onFetchPersonas,
  onCreatePersona,
  onUpdatePersona,
  onDeletePersona,
}: {
  empresa: EmpresaWithCategories
  categorias: ContactCategory[]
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
  const tabs: DetailTabItem[] = [
    {
      key: 'datos',
      label: 'Datos',
      showLabel: false,
      icon: <Info size={14} />,
      content: <DatosTab empresa={empresa} categorias={categorias} />,
    },
    {
      key: 'personas',
      label: 'Personas',
      showLabel: false,
      icon: <Users size={14} />,
      content: (
        <PersonasTab
          companyId={empresa.id}
          companyName={empresa.name}
          onFetchPersonas={onFetchPersonas}
          onCreatePersona={onCreatePersona}
          onUpdatePersona={onUpdatePersona}
          onDeletePersona={onDeletePersona}
        />
      ),
    },
    {
      key: 'usado-en',
      label: 'Usado en',
      showLabel: false,
      icon: <FileText size={14} />,
      content: (
        <UsadoEnTab companyId={empresa.id} onFetchUsage={onFetchUsage} />
      ),
    },
  ]

  return (
    <DetailTabs
      key={empresa.id}
      tabs={tabs}
      ariaLabel="Detalle de la empresa"
    />
  )
}
