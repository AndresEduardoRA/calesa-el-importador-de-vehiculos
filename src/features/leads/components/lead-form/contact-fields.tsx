'use client'

import { Loader2 } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { cn } from '@/lib/utils'
import { CountryDialCodeSelect } from '@/components/ui/country-dial-code-select'
import { AuxPhones } from './aux-phones'
import { LeadFormSection } from './form-section'
import type { UseLeadFormReturn } from './use-lead-form'

export function ContactFields({
  form,
  className,
}: {
  form: UseLeadFormReturn
  className?: string
}) {
  const {
    mode,
    isCreator,
    attemptedSubmit,
    nameValid,
    phoneValid,
    fullName,
    setFullName,
    createLocalPhone,
    setCreateLocalPhone,
    country,
    setCountry,
    editCountry,
    setEditCountry,
    editLocalPhone,
    setEditLocalPhone,
    checkingPhone,
    phoneCheck,
    phoneError,
    duplicateCreator,
    claiming,
    claimError,
    claimLead,
  } = form

  // Nombre y teléfono son el par "quién es / cómo contactarlo" — van juntos en
  // la misma fila cuando el teléfono se muestra (crear, o editar siendo el
  // creador); si no hay teléfono que mostrar, el nombre usa el ancho completo.
  const showPhone = mode === 'create' || isCreator

  return (
    <LeadFormSection
      title="Contacto"
      hint={
        mode === 'create'
          ? 'Nombre y teléfono son obligatorios.'
          : 'Datos de contacto del lead.'
      }
      {...(className ? { className } : {})}
    >
      <div className={cn(!showPhone && 'sm:col-span-2')}>
        <Field label="Nombre completo *">
          <input
            name="full_name"
            className="input"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Ej. Juan Pérez"
            autoFocus
          />
          {attemptedSubmit && !nameValid && (
            <p className="mt-1 text-sm text-(--color-rust)">
              El nombre es obligatorio.
            </p>
          )}
        </Field>
      </div>

      {/* Teléfono principal */}
      {mode === 'create' && (
        <div>
          <Field label="Teléfono principal *">
            <div className="flex gap-2">
              <CountryDialCodeSelect
                value={country.code}
                onChange={setCountry}
                className="w-32 shrink-0"
                disabled={claiming}
              />
              <input
                name="primary_phone_local"
                type="tel"
                className="input flex-1"
                placeholder="7xxxxxxx"
                value={createLocalPhone}
                onChange={(e) => setCreateLocalPhone(e.target.value)}
                disabled={claiming}
              />
            </div>
          </Field>
          {attemptedSubmit && !phoneValid && (
            <p className="mt-1.5 text-sm text-(--color-rust)">
              El teléfono es obligatorio.
            </p>
          )}
          {checkingPhone && (
            <p className="mt-1.5 flex items-center gap-1 text-xs text-(--color-ink-soft)">
              <Loader2 size={12} className="animate-spin" /> Verificando…
            </p>
          )}
          {/*
            Tres mensajes, no uno. `check_lead_phone` acota su respuesta al
            alcance del llamante (migración `20260828030000`): de un lead que
            no puede ver no llegan ni el nombre, ni el tipo, ni el id — sólo
            que el número está tomado, a quién pedírselo, y si está inactivo
            (`reclaimable`, `20260909030000`). Sin `existing_lead` tampoco hay
            lead que abrir, así que ese caso ofrece reclamarlo por teléfono en
            vez de un link.
          */}
          {!checkingPhone &&
            phoneCheck?.available === false &&
            phoneCheck.reason === 'duplicate' &&
            (phoneCheck.existing_lead ? (
              <div className="mt-1.5 space-y-1">
                <p className="text-sm text-(--color-rust)">
                  Este número ya pertenece a{' '}
                  <strong>{phoneCheck.existing_lead.full_name}</strong> (
                  {phoneCheck.existing_lead.type === 'client'
                    ? 'Cliente'
                    : 'Prospecto'}
                  ), registrado por {phoneCheck.creator?.full_name}.
                </p>
                <a
                  href={`/leads/${phoneCheck.existing_lead.id}`}
                  className="btn btn-ghost btn-sm"
                >
                  Abrir lead
                </a>
              </div>
            ) : phoneCheck.reclaimable ? (
              <div className="mt-1.5 space-y-1">
                <p className="text-sm text-(--color-rust)">
                  Este número le pertenece a{' '}
                  {phoneCheck.creator?.full_name ?? 'otro asesor'}, que está
                  inactivo hace más de 3 meses.
                </p>
                <button
                  type="button"
                  onClick={claimLead}
                  disabled={claiming}
                  className="btn btn-copper btn-sm"
                >
                  {claiming && <Loader2 size={14} className="animate-spin" />}{' '}
                  Reclamar lead
                </button>
                {claimError && (
                  <p className="text-sm text-(--color-rust)">{claimError}</p>
                )}
              </div>
            ) : (
              <p className="mt-1.5 text-sm text-(--color-rust)">
                Este número ya está registrado por otro asesor
                {phoneCheck.creator?.full_name
                  ? `. Pedile acceso a ${phoneCheck.creator.full_name}.`
                  : '.'}
              </p>
            ))}
          {phoneError && (
            <div className="mt-1.5 space-y-1">
              <p className="text-sm text-(--color-rust)">{phoneError}</p>
              {duplicateCreator && (
                <p className="text-xs text-(--color-ink-soft)">
                  Asesor: {duplicateCreator.full_name}
                  {duplicateCreator.phone ? ` · ${duplicateCreator.phone}` : ''}
                  {duplicateCreator.email ? ` · ${duplicateCreator.email}` : ''}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {mode === 'edit' && isCreator && (
        <div>
          <Field label="Teléfono principal">
            <div className="flex gap-2">
              <CountryDialCodeSelect
                value={editCountry.code}
                onChange={setEditCountry}
                className="w-32 shrink-0"
              />
              <input
                type="tel"
                className="input flex-1"
                value={editLocalPhone}
                onChange={(e) => setEditLocalPhone(e.target.value)}
                placeholder="71234567"
              />
            </div>
          </Field>
          {phoneError && (
            <div className="mt-1.5 space-y-1">
              <p className="text-sm text-(--color-rust)">{phoneError}</p>
              {duplicateCreator && (
                <p className="text-xs text-(--color-ink-soft)">
                  Asesor: {duplicateCreator.full_name}
                  {duplicateCreator.phone ? ` · ${duplicateCreator.phone}` : ''}
                  {duplicateCreator.email ? ` · ${duplicateCreator.email}` : ''}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Teléfonos adicionales — secundarios, más discretos */}
      <div className="mt-3">
        <AuxPhones form={form} />
      </div>
    </LeadFormSection>
  )
}
