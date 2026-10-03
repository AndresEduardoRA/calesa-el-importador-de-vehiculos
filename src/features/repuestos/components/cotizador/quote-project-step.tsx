'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { withReturnTo } from '@/lib/return-to'
import type { ProjectChoice } from '../../types'
import { NewProjectModal } from '../pedidos/new-project-modal'
import { PartProjectCombobox } from '../stock/part-project-combobox'

/**
 * El primer paso del cotizador cuando se llega **sin proyecto** (desde el menú, no desde
 * un proyecto): elegir el proyecto —un vehículo con su cliente— o crearlo. Al elegir,
 * sigue la hoja en `/cotizaciones-repuestos/nuevo?proyecto=…`, con el `returnTo` que ya
 * traía (si venía de otra pantalla, guardar vuelve ahí).
 *
 * Crear un proyecto pide `parts.project.write`; sin ella sólo se puede elegir.
 */
export function QuoteProjectStep({
  returnTo,
  canCreateProject,
}: {
  returnTo: string | null
  canCreateProject: boolean
}) {
  const router = useRouter()
  const [picked, setPicked] = useState<ProjectChoice | null>(null)
  const [creating, setCreating] = useState(false)

  function go(projectId: string) {
    router.push(
      withReturnTo(
        `/cotizaciones-repuestos/nuevo?proyecto=${projectId}`,
        returnTo,
      ),
    )
  }

  return (
    <Card className="mx-auto max-w-xl space-y-4 p-6">
      <div data-testid="quote-project-step" className="space-y-4">
        <div>
          <h1 className="m-0 text-xl font-bold">Cotizar repuestos</h1>
          <p className="m-0 mt-1 text-sm text-(--color-ink-soft)">
            ¿Para qué proyecto es la cotización? Elegí uno abierto o creá uno
            nuevo.
          </p>
        </div>

        <PartProjectCombobox
          value={picked}
          onChange={(project) => {
            setPicked(project)
            if (project) {
              go(project.id)
            }
          }}
          kind="vehicle"
          excludeId={null}
          ariaLabel="Proyecto de la cotización"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          {canCreateProject ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setCreating(true)}
            >
              <Plus size={14} aria-hidden /> Crear un proyecto
            </button>
          ) : (
            <span className="text-xs text-(--color-ink-faint)">
              Crear proyectos pide el permiso de editar repuestos.
            </span>
          )}
          <Link
            href={returnTo ?? '/repuestos'}
            className="text-sm text-(--color-ink-soft) hover:text-(--color-copper)"
          >
            Cancelar
          </Link>
        </div>
      </div>

      {creating && (
        <NewProjectModal
          open
          onClose={() => setCreating(false)}
          onCreated={go}
        />
      )}
    </Card>
  )
}
