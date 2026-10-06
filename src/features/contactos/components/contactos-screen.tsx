'use client'

import { useState } from 'react'
import { ContactosTabBar } from './contactos-tab-bar'
import { EmpresasScreen } from './empresas-screen'
import { CategoriasScreen } from './categorias-screen'
import { ComoSeUsaTab } from './como-se-usa-tab'
import type {
  EmpresaActionResult,
  EmpresaUsageResult,
} from '@/features/contactos/actions/empresa-actions'
import type {
  PersonaActionResult,
  PersonasListResult,
} from '@/features/contactos/actions/persona-actions'
import type { CategoriaActionResult } from '@/features/contactos/actions/categoria-actions'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { CategoriaWithCounts } from '@/features/contactos/queries/categorias'
import type { ContactCategoryPurposeKey } from '@/features/contactos/lib/contact-category-purpose'
import type {
  ContactCategory,
  ContactCompanyVisibility,
} from '@/types/database'

type TabKey = 'empresas' | 'categorias' | 'como-se-usa'

export function ContactosScreen({
  empresas,
  categorias,
  categoriasConCounts,
  canEditCategorias,
  onCreate,
  onUpdate,
  onDelete,
  onToggleVisibility,
  onFetchUsage,
  onFetchPersonas,
  onCreatePersona,
  onUpdatePersona,
  onDeletePersona,
  onCreateCategoria,
  onUpdateCategoria,
  onDeleteCategoria,
  onSetCategoriaActive,
  onSetCategoriaPurpose,
}: {
  empresas: EmpresaWithCategories[]
  categorias: ContactCategory[]
  categoriasConCounts: CategoriaWithCounts[]
  /** Ver `CategoriasScreen`/`CategoriaPurposeSelect`: hoy siempre `true`. */
  canEditCategorias: boolean
  onCreate: (formData: FormData) => Promise<EmpresaActionResult>
  onUpdate: (id: string, formData: FormData) => Promise<EmpresaActionResult>
  onDelete: (id: string) => Promise<EmpresaActionResult>
  onToggleVisibility: (
    id: string,
    visibility: ContactCompanyVisibility,
  ) => Promise<EmpresaActionResult>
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
  onCreateCategoria: (formData: FormData) => Promise<CategoriaActionResult>
  onUpdateCategoria: (
    id: string,
    formData: FormData,
  ) => Promise<CategoriaActionResult>
  onDeleteCategoria: (id: string) => Promise<CategoriaActionResult>
  onSetCategoriaActive: (
    id: string,
    isActive: boolean,
  ) => Promise<CategoriaActionResult>
  onSetCategoriaPurpose: (
    id: string,
    purposeKey: ContactCategoryPurposeKey | null,
  ) => Promise<CategoriaActionResult>
}) {
  const [activeTab, setActiveTab] = useState<TabKey>('empresas')

  const tabs = [
    { key: 'empresas' as const, label: 'Empresas', count: empresas.length },
    {
      key: 'categorias' as const,
      label: 'Categorías',
      count: categoriasConCounts.length,
    },
    { key: 'como-se-usa' as const, label: 'Cómo se usa' },
  ]

  return (
    <div className="space-y-5">
      <ContactosTabBar
        tabs={tabs}
        active={activeTab}
        onChange={(key) => setActiveTab(key as TabKey)}
      />

      {activeTab === 'empresas' && (
        <EmpresasScreen
          empresas={empresas}
          categorias={categorias}
          onCreate={onCreate}
          onUpdate={onUpdate}
          onDelete={onDelete}
          onToggleVisibility={onToggleVisibility}
          onFetchUsage={onFetchUsage}
          onFetchPersonas={onFetchPersonas}
          onCreatePersona={onCreatePersona}
          onUpdatePersona={onUpdatePersona}
          onDeletePersona={onDeletePersona}
        />
      )}
      {activeTab === 'categorias' && (
        <CategoriasScreen
          categorias={categoriasConCounts}
          canEdit={canEditCategorias}
          onCreate={onCreateCategoria}
          onUpdate={onUpdateCategoria}
          onDelete={onDeleteCategoria}
          onSetActive={onSetCategoriaActive}
          onSetPurpose={onSetCategoriaPurpose}
        />
      )}
      {activeTab === 'como-se-usa' && <ComoSeUsaTab />}
    </div>
  )
}
