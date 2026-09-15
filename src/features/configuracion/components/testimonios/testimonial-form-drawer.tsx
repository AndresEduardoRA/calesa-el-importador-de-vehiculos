'use client'

import { useState } from 'react'
import { FileText, Loader2, UserRound } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import { Card, Field } from '@/components/ui/ui'
import { Switch } from '@/components/ui/switch'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { useConfirm } from '@/components/ui/use-confirm'
import { boliviaToday, fmtDate, serializeDateOnly } from '@/lib/dates'
import {
  createWebTestimonial,
  updateWebTestimonial,
} from '@/features/configuracion/actions/web-testimonials-actions'
import { WEB_TESTIMONIAL_CONSENT_CHANNELS } from '@/features/configuracion/lib/web-testimonials-validation'
import {
  uploadNewWebTestimonialPhoto,
  validateWebTestimonialPhotoFile,
} from '@/features/configuracion/queries/web-testimonial-photo.client'
import type { LeadOption } from '@/features/configuracion/queries/web-testimonials'
import type { WebTestimonial } from '@/types/database'
import {
  TestimonialLeadTab,
  type TestimonialLeadValue,
} from './testimonial-lead-tab'

type PhotoItem =
  | { kind: 'existing'; url: string }
  | { kind: 'new'; file: File; preview: string }

const CHANNEL_LABELS = Object.fromEntries(
  WEB_TESTIMONIAL_CONSENT_CHANNELS.map((c) => [c.value, c.label]),
)

const FORM_ID = 'testimonial-form'

export function TestimonialFormDrawer({
  testimonial,
  leadsById,
  onClose,
  onSaved,
}: {
  /** `null` = alta. Con una fila, edición de esa fila. */
  testimonial: WebTestimonial | null
  leadsById: Record<string, LeadOption>
  onClose: () => void
  onSaved: () => void
}) {
  const { confirm, dialog: confirmDialog } = useConfirm()
  const [dirty, setDirty] = useState(false)

  const [clientName, setClientName] = useState(testimonial?.client_name ?? '')
  const [city, setCity] = useState(testimonial?.city ?? '')
  const [quote, setQuote] = useState(testimonial?.quote ?? '')
  const [vehicleLabel, setVehicleLabel] = useState(
    testimonial?.vehicle_label ?? '',
  )
  // Lead vinculado: independiente de `clientName` a propósito — elegirlo o
  // quitarlo nunca pisa el nombre publicado, que se sigue cargando a mano.
  const [lead, setLead] = useState<TestimonialLeadValue | null>(
    testimonial?.lead_id
      ? {
          id: testimonial.lead_id,
          name:
            leadsById[testimonial.lead_id]?.full_name ?? testimonial.lead_id,
        }
      : null,
  )

  const currentScope = {
    city: testimonial?.consent_scope_city ?? false,
    photo: testimonial?.consent_scope_photo ?? false,
    vehicle: testimonial?.consent_scope_vehicle ?? false,
  }
  const [scopeCity, setScopeCity] = useState(currentScope.city)
  const [scopePhoto, setScopePhoto] = useState(currentScope.photo)
  const [scopeVehicle, setScopeVehicle] = useState(currentScope.vehicle)

  const [photoItem, setPhotoItem] = useState<PhotoItem | null>(
    testimonial?.photo_url
      ? { kind: 'existing', url: testimonial.photo_url }
      : null,
  )
  const [photoError, setPhotoError] = useState<string | null>(null)

  // Quién/cuándo/canal no se editan una vez cargados (misma condición que la
  // action): si se cargaron mal, se borra el testimonio y se carga de nuevo.
  const consentLocked = testimonial?.consent_given_by != null
  const [consentGivenBy, setConsentGivenBy] = useState('')
  const [consentGivenAt, setConsentGivenAt] = useState<Date | null>(null)
  const [consentDateError, setConsentDateError] = useState<string | null>(null)
  const [consentChannel, setConsentChannel] = useState('')

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function markDirty() {
    if (!dirty) {
      setDirty(true)
    }
  }

  async function handleClose() {
    if (!dirty) {
      onClose()
      return
    }
    const ok = await confirm(
      'Hay cambios sin guardar en este testimonio. Se van a perder si cerrás ahora.',
      { title: 'Cerrar sin guardar', confirmLabel: 'Cerrar sin guardar' },
    )
    if (ok) {
      onClose()
    }
  }

  function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) {
      return
    }
    const invalid = validateWebTestimonialPhotoFile(file)
    if (invalid) {
      setPhotoError(invalid)
      return
    }
    setPhotoError(null)
    markDirty()
    setPhotoItem((prev) => {
      if (prev?.kind === 'new') {
        URL.revokeObjectURL(prev.preview)
      }
      return { kind: 'new', file, preview: URL.createObjectURL(file) }
    })
  }

  /**
   * `DateTimePicker` no sabe acotar un máximo (a diferencia del
   * `<input type="date" max>` que reemplaza), así que el tope de "no futuro"
   * se hace acá antes de aceptar la selección. La action vuelve a validarlo
   * igual (`validateConsentGivenAt`): esta es sólo la capa de UX.
   */
  function handleConsentDateChange(d: Date | null) {
    if (d && serializeDateOnly(d) > boliviaToday()) {
      setConsentDateError('La fecha del consentimiento no puede ser futura.')
      return
    }
    setConsentDateError(null)
    markDirty()
    setConsentGivenAt(d)
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setError(null)

    // La casilla apagada manda sin importar qué haya en photoItem: la action
    // igual fuerza photo_url a null si consent_scope_photo llega en false,
    // pero no tiene sentido ni subir un archivo que se va a descartar.
    let photoUrl = ''
    if (scopePhoto) {
      if (photoItem?.kind === 'existing') {
        photoUrl = photoItem.url
      } else if (photoItem?.kind === 'new') {
        try {
          photoUrl = await uploadNewWebTestimonialPhoto(photoItem.file)
        } catch (uploadError) {
          setSaving(false)
          setError(
            uploadError instanceof Error
              ? uploadError.message
              : 'No se pudo subir la foto.',
          )
          return
        }
      }
    }

    const formData = new FormData()
    formData.set('client_name', clientName)
    formData.set('city', city)
    formData.set('quote', quote)
    formData.set('vehicle_label', vehicleLabel)
    formData.set('lead_id', lead?.id ?? '')
    formData.set('photo_url', photoUrl)
    formData.set('consent_scope_city', String(scopeCity))
    formData.set('consent_scope_photo', String(scopePhoto))
    formData.set('consent_scope_vehicle', String(scopeVehicle))
    if (!consentLocked) {
      formData.set('consent_given_by', consentGivenBy)
      formData.set(
        'consent_given_at',
        consentGivenAt ? serializeDateOnly(consentGivenAt) : '',
      )
      formData.set('consent_channel', consentChannel)
    }

    const res = testimonial
      ? await updateWebTestimonial(testimonial.id, formData)
      : await createWebTestimonial(formData)

    setSaving(false)

    if (res.error) {
      setError(res.error)
      return
    }
    if (scopePhoto && photoItem?.kind === 'new') {
      URL.revokeObjectURL(photoItem.preview)
    }
    setDirty(false)
    onSaved()
  }

  const datosTab = (
    <div className="space-y-4 pt-4">
      <Field
        label="Cliente"
        hint="Se publica tal cual se carga: si el cliente autorizó solo iniciales, cargá iniciales acá."
      >
        <input
          className="input"
          value={clientName}
          onChange={(e) => {
            markDirty()
            setClientName(e.target.value)
          }}
          disabled={saving}
          required
        />
      </Field>

      <Field label="Texto">
        <textarea
          className="input"
          rows={4}
          value={quote}
          onChange={(e) => {
            markDirty()
            setQuote(e.target.value)
          }}
          disabled={saving}
          required
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ciudad" hint="Opcional.">
          <input
            className="input"
            value={city}
            onChange={(e) => {
              markDirty()
              setCity(e.target.value)
            }}
            disabled={saving}
          />
        </Field>
        <Field label="Vehículo" hint="Opcional.">
          <input
            className="input"
            value={vehicleLabel}
            onChange={(e) => {
              markDirty()
              setVehicleLabel(e.target.value)
            }}
            disabled={saving}
          />
        </Field>
      </div>

      <Card className="space-y-4 p-4">
        <p className="m-0 text-[11px] font-semibold tracking-[0.12em] text-(--color-ink-faint) uppercase">
          Consentimiento
        </p>

        {consentLocked ? (
          <div className="space-y-1 text-sm">
            <p className="m-0">
              Autorizó: <strong>{testimonial?.consent_given_by}</strong>
            </p>
            <p className="m-0">
              Fecha: {fmtDate(testimonial?.consent_given_at)}
            </p>
            <p className="m-0">
              Canal:{' '}
              {testimonial?.consent_channel
                ? (CHANNEL_LABELS[testimonial.consent_channel] ??
                  testimonial.consent_channel)
                : '—'}
            </p>
            <p className="m-0 text-xs text-(--color-ink-faint)">
              Cargado una vez, no se edita. Si se cargó mal, borrá este
              testimonio y creá uno nuevo.
            </p>
          </div>
        ) : (
          <>
            <p className="m-0 text-xs text-(--color-ink-faint)">
              Dejá los tres campos vacíos para guardar como borrador sin
              consentimiento todavía. Una vez cargados los tres, no se pueden
              volver a editar.
            </p>
            <Field
              label="Quién autorizó"
              hint="No se copia del nombre del cliente: cargalo aparte."
            >
              <input
                className="input"
                value={consentGivenBy}
                onChange={(e) => {
                  markDirty()
                  setConsentGivenBy(e.target.value)
                }}
                disabled={saving}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Fecha">
                <DateTimePicker
                  mode="date"
                  value={consentGivenAt}
                  onChange={handleConsentDateChange}
                  disabled={saving}
                />
                {consentDateError && (
                  <p className="m-0 mt-1 text-xs text-(--color-rust)">
                    {consentDateError}
                  </p>
                )}
              </Field>
              <Field label="Canal">
                <select
                  className="select"
                  value={consentChannel}
                  onChange={(e) => {
                    markDirty()
                    setConsentChannel(e.target.value)
                  }}
                  disabled={saving}
                >
                  <option value="">Sin elegir</option>
                  {WEB_TESTIMONIAL_CONSENT_CHANNELS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </>
        )}
      </Card>

      <Card className="space-y-4 p-4">
        <p className="m-0 text-[11px] font-semibold tracking-[0.12em] text-(--color-ink-faint) uppercase">
          Alcance
        </p>
        <p className="m-0 text-xs text-(--color-ink-faint)">
          Qué autorizó publicar el cliente. Se puede apagar siempre; una vez
          guardado, prenderla es un permiso nuevo — cargá un testimonio nuevo.
        </p>

        <Switch
          checked={scopeCity}
          onChange={(v) => {
            markDirty()
            setScopeCity(v)
          }}
          label="Ciudad"
          disabled={saving || (testimonial != null && !currentScope.city)}
        />
        <Switch
          checked={scopeVehicle}
          onChange={(v) => {
            markDirty()
            setScopeVehicle(v)
          }}
          label="Vehículo"
          disabled={saving || (testimonial != null && !currentScope.vehicle)}
        />
        <Switch
          checked={scopePhoto}
          onChange={(v) => {
            markDirty()
            setScopePhoto(v)
            setPhotoError(null)
          }}
          label="Foto"
          disabled={saving || (testimonial != null && !currentScope.photo)}
        />

        {scopePhoto && (
          <div className="flex items-start gap-3">
            <div className="aspect-square w-24 flex-none overflow-hidden rounded-lg border border-(--color-line) bg-(--color-paper)">
              {photoItem ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={
                    photoItem.kind === 'new' ? photoItem.preview : photoItem.url
                  }
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-(--color-ink-faint)">
                  Sin foto
                </div>
              )}
            </div>
            <div className="flex flex-col items-start gap-2">
              <label className="btn btn-ghost btn-sm w-fit cursor-pointer">
                {photoItem ? 'Reemplazar' : 'Subir imagen'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={onPickPhoto}
                  disabled={saving}
                />
              </label>
              {photoError && (
                <span className="text-xs text-(--color-rust)">
                  {photoError}
                </span>
              )}
            </div>
          </div>
        )}
      </Card>
    </div>
  )

  const leadTab = (
    <div className="pt-4">
      <TestimonialLeadTab
        value={lead}
        onChange={(v) => {
          markDirty()
          setLead(v)
        }}
      />
    </div>
  )

  const tabs: DetailTabItem[] = [
    {
      key: 'datos',
      label: 'Datos',
      icon: <FileText size={14} />,
      content: datosTab,
    },
    {
      key: 'lead',
      label: 'Lead',
      icon: <UserRound size={14} />,
      content: leadTab,
    },
  ]

  return (
    <>
      <Drawer
        open
        onClose={handleClose}
        title={testimonial ? 'Editar testimonio' : 'Nuevo testimonio'}
        size="lg"
        footer={
          <div className="flex items-center gap-3">
            <button
              type="submit"
              form={FORM_ID}
              className="btn btn-copper btn-sm"
              disabled={saving}
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              Guardar
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleClose}
              disabled={saving}
            >
              Cancelar
            </button>
            {error && (
              <span className="text-sm text-(--color-rust)">{error}</span>
            )}
          </div>
        }
      >
        {/* El submit vive en el footer del Drawer (fuera de este `<form>` en
          el DOM) y se asocia por `form={FORM_ID}`: así Guardar/Cancelar
          quedan fijos sin importar qué pestaña esté activa. */}
        <form id={FORM_ID} onSubmit={onSubmit}>
          <DetailTabs tabs={tabs} ariaLabel="Testimonio" />
        </form>
      </Drawer>
      {confirmDialog}
    </>
  )
}
