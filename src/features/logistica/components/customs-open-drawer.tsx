'use client'

import { useState } from 'react'
import type { CustomsDeclarationListItem } from '../types'
import type {
  DocumentType,
  ExpenseCategory,
  VehicleState,
} from '@/types/database'
import { CustomsDrawer } from './customs-drawer'

/**
 * ⚠ **Puente temporal, y va a morir entero.**
 *
 * La lista dejó de ser un grid de tarjetas con drawer: desde G8 es
 * `CustomsTable` (server) y el detalle es `/logistica/declaraciones/[id]`.
 * Lo único que sobrevive de la forma vieja es el deep link `?open=<id>`, que
 * emiten cuatro productores fuera de esta pantalla (§A.2 más el que agregó
 * G6). Migrarlos y borrar `CustomsDrawer` es un commit propio, todavía sin
 * hacer — hasta entonces este componente mantiene el drawer alcanzable para
 * los enlaces ya emitidos, y **no dibuja ninguna lista**.
 *
 * Cuando se haga esa retirada, esto se borra completo junto con
 * `customs-drawer/`, `customs-card.tsx` y `queries/customs-detail.client.ts`.
 */
export function CustomsOpenDrawer({
  list,
  canWriteCustoms,
  brokers,
  documentTypes,
  expenseCategories,
  boardStates,
  initialSelectedId,
}: {
  list: CustomsDeclarationListItem[]
  canWriteCustoms: boolean
  brokers: { id: string; name: string }[]
  documentTypes: DocumentType[]
  expenseCategories: ExpenseCategory[]
  boardStates: VehicleState[]
  /** Deep link viejo (`?open=<declarationId>`). */
  initialSelectedId?: string | undefined
}) {
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId ?? null,
  )
  const selected = list.find((d) => d.id === selectedId) ?? null

  return (
    <CustomsDrawer
      declaration={selected}
      onClose={() => setSelectedId(null)}
      canWriteCustoms={canWriteCustoms}
      brokers={brokers}
      documentTypes={documentTypes}
      expenseCategories={expenseCategories}
      boardStates={boardStates}
    />
  )
}
