'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  BookOpen,
  Check,
  HelpCircle,
  Loader2,
  MessageSquareQuote,
} from 'lucide-react'
import { Card, EmptyState, Field, PageHeader } from '@/components/ui/ui'
import { Switch } from '@/components/ui/switch'
import { updateWebSettings } from '@/features/configuracion/actions/settings-actions'
import type { SitioWebData } from '@/features/configuracion/queries/sitio-web'

/** Una referencia de sólo lectura al valor homónimo de `app_settings`
 * (comprobantes), con aviso si ambos existen y difieren. */
function CompanyReferenceHint({
  ownValue,
  referenceValue,
}: {
  ownValue: string | null
  referenceValue: string | null
}) {
  if (referenceValue == null) {
    return null
  }

  const differs = ownValue != null && ownValue !== referenceValue

  return (
    <p className="mt-1 text-xs text-(--color-ink-faint)">
      En «Datos del negocio» (comprobantes):{' '}
      <span className="font-mono">{referenceValue}</span>
      {differs && (
        <span className="ml-1 text-(--color-rust-ink)">
          · difiere de este campo
        </span>
      )}
    </p>
  )
}

/** Debajo de ~10 % el rango deja de cubrir la brecha paralelo/oficial
 * (docs/precio-publico.md §10.3). No bloquea: sólo avisa. 0 es «precio único»
 * a propósito y no dispara el aviso. */
const SLACK_WARNING_BELOW = 0.1

function slackIsBelowGap(value: string): boolean {
  if (value.trim() === '') {
    return false
  }
  const n = Number(value)
  return Number.isFinite(n) && n > 0 && n < SLACK_WARNING_BELOW
}

function SlackWarning({ value }: { value: string }) {
  if (!slackIsBelowGap(value)) {
    return null
  }
  return (
    <p className="mt-1 text-xs text-(--color-rust-ink)">
      Por debajo de ~10 % el rango deja de cubrir la brecha entre el dólar
      paralelo y el oficial: el sitio puede mostrar un «hasta» que la cotización
      real supera.
    </p>
  )
}

const SLACK_HINT =
  '0 a 1 (0.15 = 15%). 0 = precio único, sin rango (hasta = desde).'

export function SitioWebScreen({ data }: { data: SitioWebData }) {
  const { webSettings, companyReference, loadError } = data

  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // `Switch` es controlado y no emite `input`: el estado vive acá y viaja en
  // el submit por los `input type="hidden"` de la Card «Vitrina». El `?? true`
  // sólo cubre el caso sin fila (ahí la pantalla ni llega a renderizar el
  // formulario); en la base esas 4 columnas son `NOT NULL DEFAULT true`. La
  // 5ta, `show_price_ranges`, es la excepción: `NOT NULL DEFAULT false` (ver
  // su propio `useState` más abajo).
  const [showUsa, setShowUsa] = useState(webSettings?.show_usa ?? true)
  const [showChina, setShowChina] = useState(webSettings?.show_china ?? true)
  const [showOffice, setShowOffice] = useState(webSettings?.show_office ?? true)
  const [showPricesBob, setShowPricesBob] = useState(
    webSettings?.show_prices_bob ?? true,
  )
  // A diferencia de los otros 4, el default acá es `false`: docs/precio-publico.md
  // §7 — mientras esté apagado, las vistas de `web` son un no-op para el sitio.
  const [showPriceRanges, setShowPriceRanges] = useState(
    webSettings?.show_price_ranges ?? false,
  )

  // Las tres holguras son controladas sólo para poder avisar bajo el campo;
  // viajan en el submit por su propio `name`, como antes.
  const [slackUsa, setSlackUsa] = useState(
    String(webSettings?.price_range_slack_usa ?? ''),
  )
  const [slackChina, setSlackChina] = useState(
    String(webSettings?.price_range_slack_china ?? ''),
  )
  const [slackOffice, setSlackOffice] = useState(
    String(webSettings?.price_range_slack_office ?? ''),
  )

  if (webSettings == null) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Sitio web"
          subtitle="Contacto, redes y datos legales que ve elimportadordevehiculos.com."
        />
        <EmptyState
          icon={<AlertTriangle size={28} />}
          title={
            loadError != null
              ? 'No se pudo cargar la configuración del sitio'
              : 'No se encontró la fila de configuración del sitio'
          }
          description={
            loadError ??
            'public.web_settings no tiene la fila id = 1. No se puede cargar ni guardar nada acá hasta que exista.'
          }
        />
      </div>
    )
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setDone(false)

    const res = await updateWebSettings(new FormData(e.currentTarget))
    setSaving(false)

    if (res.error) {
      setError(res.error)
      return
    }
    setDone(true)
    setTimeout(() => setDone(false), 2000)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sitio web"
        subtitle="Contacto, redes, datos legales y qué inventario muestra elimportadordevehiculos.com. El tagline y los parámetros de la cola de asesores no se editan acá."
        action={
          <div className="flex items-center gap-2">
            <Link
              href="/configuracion/sitio-web/guias"
              className="btn btn-ghost btn-sm"
            >
              <BookOpen size={14} />
              Guías
            </Link>
            <Link
              href="/configuracion/sitio-web/preguntas"
              className="btn btn-ghost btn-sm"
            >
              <HelpCircle size={14} />
              Preguntas frecuentes
            </Link>
            <Link
              href="/configuracion/sitio-web/testimonios"
              className="btn btn-ghost btn-sm"
            >
              <MessageSquareQuote size={14} />
              Testimonios
            </Link>
          </div>
        }
      />

      {webSettings.whatsapp_fallback == null && (
        <p className="flex items-start gap-2 rounded-lg border border-(--color-rust) bg-(--color-surface) px-4 py-3 text-sm text-(--color-rust-ink)">
          <AlertTriangle size={16} className="mt-0.5 flex-none" />
          Falta el WhatsApp de respaldo: mientras esté vacío, un visitante que
          la cola no puede asignar se queda sin a quién escribir. El resto de
          estos datos se puede guardar igual.
        </p>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        <Card className="space-y-4 p-5">
          <p className="m-0 text-[11px] font-semibold tracking-[0.12em] text-(--color-ink-faint) uppercase">
            Identidad
          </p>
          <Field label="Nombre del sitio">
            <input
              name="site_name"
              className="input"
              defaultValue={webSettings.site_name}
              disabled={saving}
              required
            />
          </Field>
        </Card>

        <Card className="space-y-4 p-5">
          <p className="m-0 text-[11px] font-semibold tracking-[0.12em] text-(--color-ink-faint) uppercase">
            Contacto
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="WhatsApp de respaldo"
              hint='Empieza con "+", seguido del código de país y el número. Los espacios y guiones no hace falta sacarlos a mano.'
            >
              <input
                name="whatsapp_fallback"
                className="input"
                defaultValue={webSettings.whatsapp_fallback ?? ''}
                disabled={saving}
              />
            </Field>
            <Field label="Ciudad">
              <input
                name="office_city"
                className="input"
                defaultValue={webSettings.office_city ?? ''}
                disabled={saving}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Dirección">
                <input
                  name="office_address"
                  className="input"
                  defaultValue={webSettings.office_address ?? ''}
                  disabled={saving}
                />
              </Field>
            </div>
            <Field label="Horario de atención">
              <input
                name="office_hours"
                className="input"
                defaultValue={webSettings.office_hours ?? ''}
                disabled={saving}
              />
            </Field>
          </div>
        </Card>

        <Card className="space-y-4 p-5">
          <p className="m-0 text-[11px] font-semibold tracking-[0.12em] text-(--color-ink-faint) uppercase">
            Redes
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Facebook" hint="URL https de facebook.com, o vacío.">
              <input
                name="facebook_url"
                className="input"
                defaultValue={webSettings.facebook_url ?? ''}
                disabled={saving}
              />
            </Field>
            <Field label="TikTok" hint="URL https de tiktok.com, o vacío.">
              <input
                name="tiktok_url"
                className="input"
                defaultValue={webSettings.tiktok_url ?? ''}
                disabled={saving}
              />
            </Field>
          </div>
        </Card>

        <Card className="space-y-4 p-5">
          <p className="m-0 text-[11px] font-semibold tracking-[0.12em] text-(--color-ink-faint) uppercase">
            Legal
          </p>
          <p className="m-0 text-xs text-(--color-ink-faint)">
            Hoy salen en las páginas legales publicadas (cookies, privacidad,
            accesibilidad) y en los datos estructurados (JSON-LD) de todas las
            páginas del sitio; el aviso legal y los términos de uso todavía no
            existen como página. Son literales — sin tocar mayúsculas ni
            puntuación.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Field label="Razón social">
                <input
                  name="legal_business_name"
                  className="input"
                  defaultValue={webSettings.legal_business_name ?? ''}
                  disabled={saving}
                />
              </Field>
              <CompanyReferenceHint
                ownValue={webSettings.legal_business_name}
                referenceValue={companyReference?.company_legal_name ?? null}
              />
            </div>
            <div>
              <Field label="NIT">
                <input
                  name="tax_id"
                  className="input"
                  defaultValue={webSettings.tax_id ?? ''}
                  disabled={saving}
                />
              </Field>
              <CompanyReferenceHint
                ownValue={webSettings.tax_id}
                referenceValue={companyReference?.company_tax_id ?? null}
              />
            </div>
          </div>
        </Card>

        <Card className="space-y-4 p-5">
          <p className="m-0 text-[11px] font-semibold tracking-[0.12em] text-(--color-ink-faint) uppercase">
            Vitrina
          </p>
          <p className="m-0 text-xs text-(--color-ink-faint)">
            Qué muestra el sitio público. Son interruptores globales: apagar uno
            esconde ese origen entero, por más que cada vehículo siga publicado.
          </p>
          <div className="space-y-4">
            <div>
              <Switch
                checked={showUsa}
                onChange={setShowUsa}
                label="Mostrar inventario de EE. UU."
                hint="Si lo apagás, ningún vehículo de EE. UU. aparece en el sitio, aunque esté publicado."
                disabled={saving}
              />
              <input
                type="hidden"
                name="show_usa"
                value={showUsa ? 'true' : 'false'}
              />
            </div>
            <div>
              <Switch
                checked={showChina}
                onChange={setShowChina}
                label="Mostrar inventario de China"
                hint="Si lo apagás, ningún vehículo de China aparece en el sitio, aunque esté publicado."
                disabled={saving}
              />
              <input
                type="hidden"
                name="show_china"
                value={showChina ? 'true' : 'false'}
              />
            </div>
            <div>
              <Switch
                checked={showOffice}
                onChange={setShowOffice}
                label="Mostrar inventario de oficina"
                hint="Si lo apagás, ningún vehículo de oficina aparece en el sitio, aunque esté publicado."
                disabled={saving}
              />
              <input
                type="hidden"
                name="show_office"
                value={showOffice ? 'true' : 'false'}
              />
            </div>
            <div>
              <Switch
                checked={showPricesBob}
                onChange={setShowPricesBob}
                label="Mostrar precio en bolivianos"
                hint="Además del precio en dólares, que siempre se muestra."
                disabled={saving}
              />
              <input
                type="hidden"
                name="show_prices_bob"
                value={showPricesBob ? 'true' : 'false'}
              />
            </div>
            <div>
              <Switch
                checked={showPriceRanges}
                onChange={setShowPriceRanges}
                label="Mostrar el precio como rango"
                hint="Mientras esté apagado, el sitio sigue mostrando el precio de hoy (un solo número, cuando hay uno cargado). Prendelo recién cuando el sitio ya sepa pintar «desde – hasta» (docs/precio-publico.md §7). Al prenderlo se recalcula el precio público de los tres orígenes."
                disabled={saving}
              />
              <input
                type="hidden"
                name="show_price_ranges"
                value={showPriceRanges ? 'true' : 'false'}
              />
            </div>
          </div>

          <div className="grid gap-4 border-t border-(--color-line) pt-4 sm:grid-cols-3">
            <Field
              label="Holgura del rango — USA"
              hint={`${SLACK_HINT} Cuánto se abre el techo del precio público sobre la base.`}
            >
              <input
                type="number"
                name="price_range_slack_usa"
                className="input"
                min={0}
                max={1}
                step={0.01}
                value={slackUsa}
                onChange={(e) => setSlackUsa(e.target.value)}
                disabled={saving}
                required
              />
              <SlackWarning value={slackUsa} />
            </Field>
            <Field label="Holgura del rango — China" hint={SLACK_HINT}>
              <input
                type="number"
                name="price_range_slack_china"
                className="input"
                min={0}
                max={1}
                step={0.01}
                value={slackChina}
                onChange={(e) => setSlackChina(e.target.value)}
                disabled={saving}
                required
              />
              <SlackWarning value={slackChina} />
            </Field>
            <Field label="Holgura del rango — Oficina" hint={SLACK_HINT}>
              <input
                type="number"
                name="price_range_slack_office"
                className="input"
                min={0}
                max={1}
                step={0.01}
                value={slackOffice}
                onChange={(e) => setSlackOffice(e.target.value)}
                disabled={saving}
                required
              />
              <SlackWarning value={slackOffice} />
            </Field>
          </div>
        </Card>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="btn btn-copper btn-sm"
            disabled={saving}
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Guardar
          </button>

          {done && (
            <span className="flex items-center gap-1 text-sm text-pine">
              <Check size={15} /> Guardado
            </span>
          )}
          {error && (
            <span className="text-sm text-(--color-rust)">{error}</span>
          )}
        </div>
      </form>
    </div>
  )
}
