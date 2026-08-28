'use client'

import { Loader2, Trash2 } from 'lucide-react'
import { ContactFields } from './lead-form/contact-fields'
import { ClassificationFields } from './lead-form/classification-fields'
import { PersonalFields } from './lead-form/personal-fields'
import { NotesField } from './lead-form/notes-field'
import { useLeadForm } from './lead-form/use-lead-form'
import type { LeadFormProps } from './lead-form/types'

export function LeadForm(props: LeadFormProps) {
  const form = useLeadForm(props)
  const { mode, saving, error, phoneCheck } = form

  return (
    <form onSubmit={form.handleSubmit} className="space-y-5">
      {/*
        Desktop (sm+): 2 columnas balanceadas, orden de lectura en Z — el grid
        de 2 columnas coloca estas 4 secciones (en este orden del DOM) como
        fila 1: Contacto | Clasificación, fila 2: Datos personales | Notas.
        Contacto+Clasificación son obligatorias/frecuentes y de altura similar
        arriba; Datos personales/Notas (opcionales) abajo. En mobile no hay
        columnas — cae a una sola, en este mismo orden lógico de llenado.
      */}
      <div className="grid gap-5 sm:grid-cols-2 sm:items-start">
        <div className="flex flex-col gap-5">
          <ContactFields form={form} />
          <NotesField form={form} />
        </div>
        <div className="flex flex-col gap-5">
          <PersonalFields form={form} />
          <ClassificationFields
            form={form}
            canManageOrigins={props.canManageOrigins ?? false}
            {...(props.states ? { states: props.states } : {})}
          />
        </div>
      </div>

      {error && <p className="text-sm text-(--color-rust)">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--color-line) pt-3">
        {form.canDiscard ? (
          <button
            type="button"
            onClick={form.discardDraft}
            className="btn btn-ghost btn-sm text-(--color-rust)"
          >
            <Trash2 size={14} /> Descartar borrador
          </button>
        ) : (
          <span />
        )}

        <button
          type="submit"
          disabled={
            saving || (mode === 'create' && phoneCheck?.available === false)
          }
          className="btn btn-copper"
        >
          {saving && <Loader2 size={15} className="animate-spin" />}
          {mode === 'create' ? 'Crear lead' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  )
}
