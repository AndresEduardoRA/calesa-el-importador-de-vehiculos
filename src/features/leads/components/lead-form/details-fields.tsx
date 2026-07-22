'use client'

import { Field } from '@/components/ui/ui'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { LEAD_ORIGIN_OPTIONS } from '@/features/leads/lib/lead-origin'
import type { LeadType } from '@/types/database'
import { Pill } from './pill'
import { LeadFormSection } from './form-section'
import { GENDER_OPTIONS, TYPE_OPTIONS, type LeadInitialState } from './types'
import type { UseLeadFormReturn } from './use-lead-form'

export function DetailsFields({
  form,
  states,
}: {
  form: UseLeadFormReturn
  states?: LeadInitialState[]
}) {
  const {
    mode,
    isClient,
    type,
    setType,
    typeError,
    origin,
    setOrigin,
    gender,
    setGender,
    currentStateId,
    setCurrentState,
    age,
    setAge,
    city,
    setCity,
    countryText,
    setCountryText,
    address,
    setAddress,
    notes,
    setNotes,
  } = form

  return (
    <>
      <LeadFormSection title="Clasificación">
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
          )}
        </div>
      </LeadFormSection>

      <LeadFormSection title="Datos personales" hint="Opcionales.">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Edad">
              <input
                name="age"
                type="number"
                className="input"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="Ej. 35"
              />
            </Field>

            <Field label="Ciudad">
              <input
                name="city"
                className="input"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Santa Cruz, La Paz…"
              />
            </Field>

            <Field label="País">
              <input
                name="country"
                className="input"
                value={countryText}
                onChange={(e) => setCountryText(e.target.value)}
              />
            </Field>

            <div className="sm:col-span-2">
              <Field label="Dirección">
                <input
                  name="address"
                  className="input"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Calle, número, barrio…"
                />
              </Field>
            </div>
          </div>

          <div>
            <p className="label mb-1.5">Género</p>
            <div className="flex flex-wrap gap-1.5">
              {GENDER_OPTIONS.map((o) => (
                <Pill
                  key={o.value}
                  selected={gender === o.value}
                  onClick={() => setGender(o.value)}
                  activeStyle={{
                    background:
                      o.value === ''
                        ? 'var(--color-ink-soft)'
                        : 'var(--color-copper)',
                  }}
                >
                  {o.label}
                </Pill>
              ))}
            </div>
          </div>
        </div>
      </LeadFormSection>

      <LeadFormSection title="Notas">
        <textarea
          name="notes"
          rows={3}
          className="textarea w-full"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Observaciones, intereses, referencias…"
        />
      </LeadFormSection>
    </>
  )
}
