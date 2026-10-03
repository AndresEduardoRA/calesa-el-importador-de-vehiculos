'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Globe, Loader2, Lock, Star, TriangleAlert } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { useConfirm } from '@/components/ui/use-confirm'
import { Field } from '@/components/ui/ui'
import type { PublishPatch, PublishResult, WebVisibility } from './types'

/**
 * Publicar / despublicar una ficha en `elimportadordevehiculos.com`.
 *
 * **Por qué es un panel propio y no un campo más del editor.** Publicar manda
 * algo a internet, así que tiene que ser una decisión que alguien toma a
 * propósito:
 *
 *  1. El editor completo (`CatalogVehicleModal` / `OfficeVehicleModal`) guarda
 *     ~30 campos de una vez y difiere la subida de imágenes al Guardar. Con
 *     `is_public` adentro, corregir un kilometraje mandaría el vehículo al
 *     sitio sin que nadie lo hubiera decidido — y peor, despublicarlo sin
 *     querer al abrir un formulario viejo.
 *  2. Despublicar tiene que ser un clic desde el listado, no abrir un editor
 *     de treinta campos.
 *  3. El panel tiene que **mostrar la consecuencia** (sin fotos, sin precio,
 *     categoría inactiva, vitrina global apagada), y esos datos no viven en el
 *     draft del editor.
 *  4. La escritura es una action angosta, con `.select()` para no decir
 *     «Guardado» cuando la RLS rechazó sin error — mismo reparto que
 *     `updateOfficeVehiclePrice`.
 *
 * Presentacional y agnóstico del origen: recibe la visibilidad ya resuelta por
 * el `lib/web-visibility.ts` de cada feature (que espeja el `WHERE` de SU
 * vista) y una `onChange` que es la server action ya atada al id.
 */
export function PublishToWebPanel({
  visibility,
  defaultsPublic,
  canManage,
  highlight,
  priceOverride,
  priceSource,
  internalNote,
  onChange,
  onSaved,
}: {
  visibility: WebVisibility
  /**
   * Si la columna `is_public` de ESTA tabla nace en `true`. La asimetría es
   * real (`catalog_vehicles` arranca en `false`; `vehicles` y
   * `office_vehicles`, en `true`) y el panel la dice en vez de esconderla.
   */
  defaultsPublic: boolean
  canManage: boolean
  /** `undefined` = este origen no ofrece destacar. */
  highlight?: boolean | undefined
  /** `undefined` = este origen no tiene override de precio público. */
  priceOverride?: { usd: number | null; note: string | null } | undefined
  /** Una línea: de dónde sale el precio que ve el visitante en este origen. */
  priceSource: string
  /** Una línea sobre qué campos internos NO salen nunca al sitio. */
  internalNote?: string | undefined
  onChange: (patch: PublishPatch) => Promise<PublishResult>
  onSaved?: (() => void) | undefined
}) {
  const { confirm, dialog } = useConfirm()
  const [pending, startTransition] = useTransition()

  // Repintado optimista mientras el viaje al servidor está en curso. Se
  // resincroniza solo cuando llegan props frescas (ajuste en render, el mismo
  // patrón que usa `FlujosScreen` con `prevData`), así que un `router.
  // refresh()` exitoso lo reemplaza sin parpadeo y un error lo revierte.
  const [prevPublished, setPrevPublished] = useState(visibility.published)
  const [pendingPublished, setPendingPublished] = useState<boolean | null>(null)
  if (visibility.published !== prevPublished) {
    setPrevPublished(visibility.published)
    setPendingPublished(null)
  }
  const published = pendingPublished ?? visibility.published

  const [prevHighlight, setPrevHighlight] = useState(highlight)
  const [pendingHighlight, setPendingHighlight] = useState<boolean | null>(null)
  if (highlight !== prevHighlight) {
    setPrevHighlight(highlight)
    setPendingHighlight(null)
  }
  const highlighted = pendingHighlight ?? highlight ?? false

  // Draft del override de precio. Se siembra de las props y se resincroniza
  // mientras no haya edición en curso — nunca pisa lo que el usuario escribió.
  const [priceDraft, setPriceDraft] = useState({
    usd: priceOverride?.usd != null ? String(priceOverride.usd) : '',
    note: priceOverride?.note ?? '',
  })
  const [priceDirty, setPriceDirty] = useState(false)
  const [prevPriceOverride, setPrevPriceOverride] = useState(priceOverride)
  if (priceOverride !== prevPriceOverride) {
    setPrevPriceOverride(priceOverride)
    if (!priceDirty) {
      setPriceDraft({
        usd: priceOverride?.usd != null ? String(priceOverride.usd) : '',
        note: priceOverride?.note ?? '',
      })
    }
  }

  function run(patch: PublishPatch, revert: () => void, okMessage: string) {
    startTransition(async () => {
      const res = await onChange(patch)
      if (res.error) {
        revert()
        toast.error(res.error)
        return
      }
      toast.success(okMessage)
      onSaved?.()
    })
  }

  async function togglePublished(next: boolean) {
    if (next) {
      const ok = await confirm(
        visibility.blockers.length > 0
          ? `Esto lo manda a elimportadordevehiculos.com, público para cualquiera. Ojo: hoy no se vería igual — ${visibility.blockers
              .map((b) => b.label)
              .join(' ')}`
          : 'Esto lo manda a elimportadordevehiculos.com, donde lo ve cualquiera sin iniciar sesión. ¿Publicarlo?',
        { title: 'Publicar en el sitio', confirmLabel: 'Publicar' },
      )
      if (!ok) {
        return
      }
    }
    setPendingPublished(next)
    run(
      { is_public: next },
      () => setPendingPublished(null),
      next ? 'Publicado en el sitio' : 'Quitado del sitio',
    )
  }

  function toggleHighlight(next: boolean) {
    setPendingHighlight(next)
    run(
      { public_highlight: next },
      () => setPendingHighlight(null),
      next ? 'Marcado como destacado' : 'Ya no está destacado',
    )
  }

  function savePrice() {
    const raw = priceDraft.usd.trim()
    const parsed = raw ? Number(raw) : null
    if (raw && (!Number.isFinite(parsed) || (parsed ?? 0) < 0)) {
      toast.error('El precio público tiene que ser un número no negativo.')
      return
    }
    run(
      {
        public_price_usd: parsed,
        public_price_note: priceDraft.note.trim() || null,
      },
      () => {},
      'Precio público guardado',
    )
    setPriceDirty(false)
  }

  const statusTone = !published
    ? 'badge'
    : visibility.visible
      ? 'badge badge-pine'
      : 'badge badge-rust'

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-(--color-line) bg-(--color-surface-2) px-3.5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Globe size={15} className="flex-none text-(--color-copper-ink)" />
          <span className={statusTone}>
            {!published
              ? 'Fuera de la web'
              : visibility.visible
                ? 'Se ve en el sitio'
                : 'No se ve en el sitio'}
          </span>
          {pending && (
            <Loader2
              size={13}
              className="animate-spin text-(--color-ink-faint)"
            />
          )}
        </div>

        {visibility.blockers.length > 0 && (
          <ul className="m-0 mt-2.5 list-none space-y-1.5 p-0">
            {visibility.blockers.map((b) => (
              <li
                key={b.key}
                className="flex items-start gap-1.5 text-[12.5px] leading-relaxed text-(--color-rust-ink)"
              >
                <TriangleAlert size={12} className="mt-0.5 flex-none" />
                <span>{b.label}</span>
              </li>
            ))}
          </ul>
        )}

        {visibility.warnings.length > 0 && (
          <ul className="m-0 mt-2.5 list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-(--color-ink-faint)">
            {visibility.warnings.map((w) => (
              <li key={w.key}>{w.label}</li>
            ))}
          </ul>
        )}
      </div>

      {canManage ? (
        <div className="space-y-3">
          <Switch
            checked={published}
            onChange={(v) => void togglePublished(v)}
            disabled={pending}
            label="Publicar en el sitio"
            hint={
              defaultsPublic
                ? 'En este origen los vehículos nacen dentro de la vitrina: si no querés que se vea, hay que apagarlo a mano.'
                : 'En este origen los vehículos nacen fuera de la vitrina: se publican de a uno.'
            }
            size="sm"
          />

          {highlight !== undefined && (
            <Switch
              checked={highlighted}
              onChange={toggleHighlight}
              disabled={pending}
              label="Destacado"
              hint="El sitio lo puede mostrar arriba del resto. No reemplaza a publicar: sin publicar, destacar no hace nada."
              size="sm"
            />
          )}
        </div>
      ) : (
        <p className="m-0 flex items-center gap-1.5 text-[12.5px] text-(--color-ink-faint)">
          <Lock size={12} /> Publicar y despublicar requiere el permiso
          «Publicar en la vitrina del sitio».
        </p>
      )}

      <div className="space-y-2 border-t border-(--color-line) pt-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[12.5px] text-(--color-ink-faint)">
            Precio que ve el visitante
          </span>
          <span className="tabular text-right text-sm font-semibold">
            {visibility.publicPrice}
          </span>
        </div>
        <p className="m-0 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
          {priceSource}
        </p>
        {internalNote && (
          <p className="m-0 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
            <Lock size={11} className="mt-0.5 flex-none" />
            <span>{internalNote}</span>
          </p>
        )}
      </div>

      {canManage && priceOverride !== undefined && (
        <div className="space-y-3 border-t border-(--color-line) pt-3">
          <Field
            label="Precio público (override)"
            hint="Vacío = el sitio muestra «Consultar precio»."
          >
            <input
              type="number"
              step="0.01"
              min="0"
              value={priceDraft.usd}
              onChange={(e) => {
                setPriceDraft((d) => ({ ...d, usd: e.target.value }))
                setPriceDirty(true)
              }}
              className="input tabular text-sm"
              placeholder="—"
            />
          </Field>
          <Field
            label="Nota del precio"
            hint="Texto corto que el sitio muestra al lado del precio."
          >
            <input
              value={priceDraft.note}
              onChange={(e) => {
                setPriceDraft((d) => ({ ...d, note: e.target.value }))
                setPriceDirty(true)
              }}
              className="input text-sm"
              placeholder="Ej. Puesto en Santa Cruz"
            />
          </Field>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={savePrice}
              disabled={pending || !priceDirty}
              className="btn btn-copper btn-sm"
            >
              {pending && <Loader2 size={13} className="animate-spin" />}{' '}
              Guardar precio
            </button>
          </div>
        </div>
      )}

      {highlight !== undefined && !published && highlighted && (
        <p className="m-0 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-(--color-ink-faint)">
          <Star size={11} className="mt-0.5 flex-none" />
          <span>
            Está marcado como destacado pero no publicado: no se destaca en
            ningún lado hasta que se publique.
          </span>
        </p>
      )}

      {dialog}
    </div>
  )
}
