'use client'

import { Field } from '@/components/ui/ui'
import { Pill } from './pill'
import { LeadFormSection } from './form-section'
import { GENDER_OPTIONS } from './types'
import type { UseLeadFormReturn } from './use-lead-form'

export function PersonalFields({
  form,
  className,
}: {
  form: UseLeadFormReturn
  className?: string
}) {
  const {
    gender,
    setGender,
    age,
    setAge,
    city,
    setCity,
    countryText,
    setCountryText,
    address,
    setAddress,
  } = form

  return (
    <LeadFormSection
      title="Datos personales"
      hint="Opcionales."
      {...(className ? { className } : {})}
    >
      <div className="space-y-4">
        {/* Edad + ubicación: campos cortos de perfil, se leen/llenan como grupo */}
        <div className="grid gap-3 sm:grid-cols-3">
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
        </div>

        <Field label="Dirección">
          <input
            name="address"
            className="input"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Calle, número, barrio…"
          />
        </Field>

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
  )
}
