'use client'

import { Field } from '@/components/ui/ui'
import { SegmentedControl } from '@/components/ui/segmented-control'
import type { LeadType } from '@/types/database'
import { Pill } from './pill'
import { LeadFormSection } from './form-section'
import { LEAD_ORIGIN_OPTIONS } from '@/features/leads/lib/lead-origin'
import { TYPE_OPTIONS, type LeadInitialState } from './types'
import type { UseLeadFormReturn } from './use-lead-form'

export function ClassificationFields({
  form,
  states,
  className,
}: {
  form: UseLeadFormReturn
  states?: LeadInitialState[]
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
          <p className="label mb-1.5">Origen</p>
          <div className="flex flex-wrap gap-1.5">
            <Pill
              selected={origin === ''}
              onClick={() => setOrigin('')}
              activeStyle={{ background: 'var(--color-ink-soft)' }}
            >
              Sin especificar
            </Pill>
            {LEAD_ORIGIN_OPTIONS.map((o) => (
              <Pill
                key={o.value}
                selected={origin === o.value}
                onClick={() => setOrigin(o.value)}
                activeStyle={{ background: o.color }}
              >
                {o.icon}
                {o.label}
              </Pill>
            ))}
          </div>
        </div>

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
