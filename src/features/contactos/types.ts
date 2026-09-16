import type {
  ContactCompanyRelation,
  ContactCompanyVisibility,
} from '@/types/database'

export interface EmpresaRadioOption<T extends string> {
  value: T
  label: string
  description: string
}

export const RELATION_OPTIONS: EmpresaRadioOption<ContactCompanyRelation>[] = [
  {
    value: 'company',
    label: 'Empresa',
    description: 'Proveedor o prestador directo.',
  },
  {
    value: 'intermediary',
    label: 'Intermediario',
    description: 'Gestiona en nombre de otros.',
  },
  {
    value: 'both',
    label: 'Empresa e intermediario',
    description: 'Es empresa e intermediario a la vez.',
  },
]

export const VISIBILITY_OPTIONS: EmpresaRadioOption<ContactCompanyVisibility>[] =
  [
    {
      value: 'private',
      label: 'Privado',
      description: 'Solo vos lo ves y lo podés elegir.',
    },
    {
      value: 'shared',
      label: 'Compartido con el equipo',
      description: 'Todo admin/dueño lo ve, edita y puede elegir.',
    },
  ]
