'use client'

import { useState } from 'react'
import type { CustomsDeclarationListItem } from '../types'
import type {
  DocumentType,
  ExpenseCategory,
  VehicleState,
} from '@/types/database'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import { CustomsCard } from './customs-card'
import { CustomsDrawer } from './customs-drawer'

export function CustomsListClient({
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
  /** Deep link desde la ficha del vehículo (`?open=<declarationId>`). */
  initialSelectedId?: string | undefined
}) {
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId ?? null,
  )
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('customs')
  const selected = list.find((d) => d.id === selectedId) ?? null

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((declaration) => {
          const visitedAt = visited.at('customs', declaration.id)
          return (
            <CustomsCard
              key={declaration.id}
              declaration={declaration}
              visitedAt={visitedAt}
              isLastVisited={visitedAt != null && visitedAt === lastVisitedAt}
              onOpen={() => {
                markVisited('customs', declaration.id)
                setSelectedId(declaration.id)
              }}
            />
          )
        })}
      </div>

      <CustomsDrawer
        declaration={selected}
        onClose={() => setSelectedId(null)}
        canWriteCustoms={canWriteCustoms}
        brokers={brokers}
        documentTypes={documentTypes}
        expenseCategories={expenseCategories}
        boardStates={boardStates}
      />
    </>
  )
}
