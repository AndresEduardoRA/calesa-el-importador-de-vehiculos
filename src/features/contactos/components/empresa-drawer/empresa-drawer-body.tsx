'use client'

import { FileText, Info } from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import type { EmpresaUsageResult } from '@/features/contactos/actions/empresa-actions'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'
import { DatosTab } from './datos-tab'
import { UsadoEnTab } from './usado-en-tab'

export function EmpresaDrawerBody({
  empresa,
  categorias,
  onFetchUsage,
}: {
  empresa: EmpresaWithCategories
  categorias: ContactCategory[]
  onFetchUsage: (companyId: string) => Promise<EmpresaUsageResult>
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
