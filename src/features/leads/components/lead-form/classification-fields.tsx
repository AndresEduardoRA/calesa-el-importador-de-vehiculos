'use client'

import { useEffect, useState } from 'react'
import { Settings2 } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { SegmentedControl } from '@/components/ui/segmented-control'
import type { LeadOriginRow, LeadType } from '@/types/database'
import { Pill } from './pill'
import { LeadFormSection } from './form-section'
import { getLeadOriginIcon } from '@/features/leads/lib/lead-origin-icons'
import { fetchLeadOrigins } from '@/features/leads/queries/lead-origins.client'
import { ManageLeadOriginsModal } from './manage-lead-origins-modal'
import { TYPE_OPTIONS, type LeadInitialState } from './types'
import type { UseLeadFormReturn } from './use-lead-form'

export function ClassificationFields({
  form,
  states,
  canManageOrigins = false,
  className,
}: {
  form: UseLeadFormReturn
  states?: LeadInitialState[]
  /** Solo admin/owner (por perspectiva — nunca decide si se puede escribir). */
  canManageOrigins?: boolean
  className?: string
}) {
  const {
    mode,
    isClient,
    type,
    setType,
    typeError,
    origin,
    setOrigin,
    currentStateId,
    setCurrentState,
  } = form

  // Self-fetch en vez de prop-threading: `is_active` viaja bajo RLS de
  // lectura abierta a cualquier autenticado, así que un fetch de cliente
  // alcanza y evita arrastrar `origins` por las ~9 páginas/componentes que
  // renderizan el formulario de lead (mismo criterio que
  // `fetchLeadFavoriteStatus`).
  const [origins, setOrigins] = useState<LeadOriginRow[] | null>(null)
  useEffect(() => {
    let canceled = false
    fetchLeadOrigins().then((rows) => {
      if (!canceled) {
        setOrigins(rows)
      }
    })
    return () => {
      canceled = true
    }
  }, [])

  // El origen que este formulario ya tiene seleccionado nunca desaparece de
  // la lista aunque se archive mientras el formulario está abierto — solo se
  // dejan de OFRECER para uno nuevo.
  const visibleOrigins = (origins ?? [])
    .filter((o) => o.is_active || o.key === origin)
    .sort((a, b) => a.sort_order - b.sort_order)

  const [manageOpen, setManageOpen] = useState(false)

  return (
    <LeadFormSection
      title="Clasificación"
      {...(className ? { className } : {})}
    >
      <div className="space-y-4">
        <div data-field="type">
          <p className="label mb-1.5">Tipo</p>
          <SegmentedControl
            options={TYPE_OPTIONS}
            value={type}
            onChange={(v) => setType(v as LeadType)}
            disabled={isClient}
            ariaLabel="Tipo de lead"
          />
          {type === 'client' && !isClient && (
            <p className="mt-1.5 text-xs text-(--color-ink-soft)">
              Una vez convertido a cliente, no puede revertirse.
            </p>
          )}
          {typeError && (
            <p className="mt-1.5 text-sm text-(--color-rust)">{typeError}</p>
          )}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="label">Origen</p>
            {canManageOrigins && (
              <button
                type="button"
                onClick={() => setManageOpen(true)}
                className="btn btn-ghost btn-sm gap-1 py-0.5 text-xs"
              >
                <Settings2 size={12} /> Gestionar orígenes
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Pill
              selected={origin === ''}
              onClick={() => setOrigin('')}
              activeStyle={{ background: 'var(--color-ink-soft)' }}
            >
              Sin especificar
            </Pill>
            {visibleOrigins.map((o) => {
              const Icon = getLeadOriginIcon(o.icon_name)
              return (
                <Pill
                  key={o.key}
                  selected={origin === o.key}
                  onClick={() => setOrigin(o.key)}
                  activeStyle={{ background: o.color }}
                >
                  <Icon size={12} />
                  {o.label}
                  {!o.is_active && ' (archivado)'}
                </Pill>
              )
            })}
          </div>
        </div>

        {canManageOrigins && (
          <ManageLeadOriginsModal
            open={manageOpen}
            onClose={() => setManageOpen(false)}
            origins={origins ?? []}
            onChanged={setOrigins}
          />
        )}

        {mode === 'create' && states && states.length > 0 && (
          <div className="sm:max-w-xs">
            <Field label="Estado inicial">
              <select
                name="current_state_id"
                className="select"
                value={currentStateId}
                onChange={(e) => setCurrentState(e.target.value)}
              >
                <option value="">— Ninguno —</option>
                {states
                  .filter((st) => st.is_initial)
                  .map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
        )}
      </div>
    </LeadFormSection>
  )
}
