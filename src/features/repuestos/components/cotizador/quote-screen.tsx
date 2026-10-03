'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useConfirm } from '@/components/ui/use-confirm'
import type { PartCurrency } from '@/types/database'
import {
  acceptPartQuoteAction,
  createPartQuoteWithLines,
  deletePartQuoteDraft,
  savePartQuoteLines,
} from '../../actions/part-quote-actions'
import { CURRENCY_OPTIONS } from '../../lib/money'
import type { QuoteBlock } from '../../quote/lib/quote-engine'
import {
  describeMissing,
  summarizeBlock,
  toSaveInput,
  viewLine,
  type DraftLine,
  type LineView,
} from '../../quote/lib/quote-lines'
import type { QuoteSnapshot } from '../../quote/lib/quote-snapshot'
import type {
  PartQuoteView,
  PedidoState,
  QuoteProjectContext,
  QuoteWarehouseOptions,
  SelectOption,
} from '../../types'
import { QuoteAcceptDialog } from './quote-accept-dialog'
import { QuoteBlockSheet } from './quote-block-sheet'
import { QuoteCurrencyNotConfigured } from './quote-currency-not-configured'
import { QuoteHeaderCard } from './quote-header-card'
import { QuoteReferenceAside } from './quote-reference-aside'
import { QuoteStatusBadge } from './quote-status-badge'

const BLOCKS: readonly QuoteBlock[] = ['import', 'local']

/** Lo que se guardaría (líneas, moneda y bodega), para saber si hay algo sin guardar. */
function fingerprint(
  lines: readonly DraftLine[],
  currency: PartCurrency,
  warehouseId: string | null,
) {
  return JSON.stringify([currency, warehouseId, lines.map(toSaveInput)])
}

/**
 * La pantalla del cotizador (`/cotizaciones-repuestos/nuevo` y `/[id]`): **dueña del
 * estado** de las líneas, de la moneda y de qué falta guardar. Las hojas, la referencia y
 * el diálogo de aceptar son presentacionales.
 *
 * Tres modos, de un solo componente:
 *  · **nueva** (`quote` ausente): se arma contra la configuración vigente de cada moneda
 *    (`snapshots`) y se crea al guardar;
 *  · **borrador** (`quote` en `draft`, con permiso): se edita contra la **foto** de la
 *    cotización y se guarda en el lugar;
 *  · **de sólo lectura**: una aceptada o descartada, o quien sólo puede leer costos.
 *
 * El total que se ve es una vista previa del motor (`viewLine`); **lo que se guarda lo
 * calcula la acción con la foto de la base**. Guardar vuelve al proyecto de origen
 * (`returnTo`); aceptar muestra antes qué repuestos va a crear y después lleva al proyecto
 * con los nuevos resaltados.
 */
export function QuoteScreen({
  project,
  quote,
  snapshots,
  typeOptions,
  warehouses,
  returnTo,
  canWrite,
  canAccept,
  canConfigure,
  acceptStates,
}: {
  project: QuoteProjectContext
  /** La cotización guardada; sin ella, es una nueva. */
  quote?: PartQuoteView
  /** Sólo nueva: la configuración vigente de cada moneda (una moneda sin foto no tiene nada cargado). */
  snapshots?: Partial<Record<PartCurrency, QuoteSnapshot>>
  typeOptions: readonly SelectOption[]
  /** Las bodegas de EEUU que se pueden elegir como origen (y si la categoría está marcada). */
  warehouses: QuoteWarehouseOptions
  returnTo: string | null
  canWrite: boolean
  canAccept: boolean
  canConfigure: boolean
  /** Las fases iniciales activas, para el diálogo de aceptar. */
  acceptStates: readonly PedidoState[]
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const isNew = quote == null
  const readOnly = isNew ? !canWrite : !canWrite || quote.status !== 'draft'
  const projectHref = `/repuestos/proyectos/${project.id}`
  const backHref = returnTo ?? projectHref

  const [currency, setCurrency] = useState<PartCurrency>(
    quote?.currency ?? 'USD',
  )
  // Una cotización nueva con una sola bodega posible la trae elegida; con varias, se elige.
  const [warehouseId, setWarehouseId] = useState<string | null>(
    quote
      ? quote.warehouseId
      : warehouses.options.length === 1
        ? (warehouses.options[0]?.value ?? null)
        : null,
  )
  const [lines, setLines] = useState<DraftLine[]>(quote?.lines ?? [])
  const [savedPrint, setSavedPrint] = useState(() =>
    isNew
      ? fingerprint([], 'USD', warehouseId)
      : fingerprint(quote.lines, quote.currency, quote.warehouseId),
  )
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [acceptOpen, setAcceptOpen] = useState(false)
  const nextKey = useRef(0)

  const snapshot: QuoteSnapshot | null = isNew
    ? (snapshots?.[currency] ?? null)
    : quote.snapshot

  const views = useMemo(() => {
    const map = new Map<string, LineView>()
    if (snapshot) {
      for (const line of lines) {
        map.set(line.key, viewLine(snapshot, line))
      }
    }
    return map
  }, [lines, snapshot])

  const dirty = fingerprint(lines, currency, warehouseId) !== savedPrint

  // Salir con cambios sin guardar: que el navegador avise.
  useEffect(() => {
    if (!dirty || readOnly) {
      return
    }
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, readOnly])

  const incomplete = lines.flatMap((line) => {
    const view = views.get(line.key)
    const missing = view ? describeMissing(view) : null
    return missing ? [{ line, missing }] : []
  })

  function patchLine(key: string, patch: Partial<DraftLine>) {
    setLines((prev) =>
      prev.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    )
  }

  function addLine(block: QuoteBlock, description: string) {
    nextKey.current += 1
    const line: DraftLine = {
      key: `new-${nextKey.current}`,
      id: null,
      block,
      description,
      partTypeId: null,
      cost: null,
      logisticsOverride: null,
      boxOverride: null,
    }
    setLines((prev) => [...prev, line])
  }

  function removeLine(key: string) {
    setLines((prev) => prev.filter((l) => l.key !== key))
  }

  function changeCurrency(next: PartCurrency) {
    if (next === currency) {
      return
    }
    const hadOverrides = lines.some(
      (l) => l.logisticsOverride != null || l.boxOverride != null,
    )
    setCurrency(next)
    // Los montos pisados eran de la moneda anterior: no se convierten, se descartan.
    setLines((prev) =>
      prev.map((l) => ({ ...l, logisticsOverride: null, boxOverride: null })),
    )
    if (hadOverrides) {
      toast.info(
        'Cambiar la moneda no convierte nada: la logística y la caja pisadas volvieron a lo sugerido.',
      )
    }
  }

  /** Guarda (crea o actualiza). Devuelve el error, o `null` si salió bien. */
  async function persist(): Promise<string | null> {
    const inputs = lines.map(toSaveInput)
    if (isNew) {
      const result = await createPartQuoteWithLines({
        projectId: project.id,
        currency,
        warehouseId,
        lines: inputs,
      })
      return result.error ?? null
    }
    const result = await savePartQuoteLines({
      quoteId: quote.id,
      warehouseId,
      lines: inputs,
    })
    if (result.error) {
      return result.error
    }
    // Las líneas nuevas ya tienen id en la base: guardar de nuevo no las duplica.
    const ids = result.lineIds ?? []
    const saved = lines.map((l, i) => ({ ...l, id: l.id ?? ids[i] ?? null }))
    setLines(saved)
    setSavedPrint(fingerprint(saved, currency, warehouseId))
    return null
  }

  async function save() {
    setBusy('save')
    setError(null)
    const failure = await persist()
    setBusy(null)
    if (failure) {
      setError(failure)
      toast.error(failure)
      return
    }
    setSavedPrint(fingerprint(lines, currency, warehouseId))
    toast.success('Cotización guardada.')
    router.push(backHref)
  }

  async function startAccept() {
    setError(null)
    if (dirty) {
      setBusy('save')
      const failure = await persist()
      setBusy(null)
      if (failure) {
        setError(failure)
        toast.error(failure)
        return
      }
    }
    setAcceptOpen(true)
  }

  async function confirmAccept(stateId: string | null) {
    if (quote == null) {
      return null
    }
    const result = await acceptPartQuoteAction({
      quoteId: quote.id,
      stateId,
    })
    if (result.error) {
      if (result.conflict) {
        // Alguien la aceptó antes: la pantalla pasa a ser de sólo lectura.
        router.refresh()
      }
      return {
        error: result.error,
        ...(result.conflict ? { conflict: true as const } : {}),
      }
    }
    toast.success('Cotización aceptada: repuestos creados.')
    const ids = (result.itemIds ?? []).join(',')
    router.push(`${projectHref}${ids ? `?resaltar=${ids}` : ''}`)
    return null
  }

  /** «Volver» con cambios sin guardar: pregunta antes de perderlos. */
  async function leaveWithoutSaving() {
    const ok = await confirm(
      'Hay cambios sin guardar en la cotización. Si salís ahora se pierden.',
      { title: 'Salir sin guardar', confirmLabel: 'Salir sin guardar' },
    )
    if (ok) {
      setSavedPrint(fingerprint(lines, currency, warehouseId))
      router.push(backHref)
    }
  }

  async function discard() {
    if (quote == null) {
      return
    }
    const ok = await confirm(
      'Se borra el borrador y sus líneas. No se puede deshacer.',
      { title: 'Borrar la cotización', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }
    setBusy('delete')
    const result = await deletePartQuoteDraft(quote.id)
    setBusy(null)
    if (result.error) {
      toast.error(result.error)
      return
    }
    setSavedPrint(fingerprint(lines, currency, warehouseId))
    toast.success('Cotización borrada.')
    router.push(backHref)
  }

  const blockLines = (block: QuoteBlock) =>
    lines.filter((l) => l.block === block)
  const blockViews = (block: QuoteBlock) =>
    blockLines(block).flatMap((l) => {
      const v = views.get(l.key)
      return v ? [v] : []
    })

  const acceptItems = lines.flatMap((l) => {
    const v = views.get(l.key)
    return v?.total != null
      ? [{ key: l.key, description: l.description, price: v.total }]
      : []
  })
  const canStartAccept =
    !isNew &&
    canAccept &&
    !readOnly &&
    lines.length > 0 &&
    incomplete.length === 0 &&
    busy == null

  return (
    <div
      className="min-w-0 space-y-5"
      data-quote-screen
      data-saving={busy ?? undefined}
    >
      <Link
        href={backHref}
        onClick={(e) => {
          if (dirty && !readOnly) {
            e.preventDefault()
            void leaveWithoutSaving()
          }
        }}
        className="relative inline-flex items-center gap-1.5 text-sm text-(--color-ink-soft) after:absolute after:-inset-4 after:content-[''] hover:text-(--color-copper)"
      >
        <span aria-hidden>←</span> {returnTo ? 'Volver' : 'Proyecto'}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="kicker mb-2">Cotizador de repuestos</p>
          <h1 className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl leading-tight font-bold">
            <span className="min-w-0 break-words">{project.vehicle.label}</span>
            {!isNew && <QuoteStatusBadge status={quote.status} />}
            {!isNew && <span className="badge">{quote.currency}</span>}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isNew && !readOnly && (
            <SegmentedControl
              options={CURRENCY_OPTIONS}
              value={currency}
              onChange={(v) => changeCurrency(v === 'BOB' ? 'BOB' : 'USD')}
              ariaLabel="Moneda de la cotización"
              size="sm"
              disabled={busy != null}
            />
          )}
          {!readOnly && !isNew && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy != null}
              onClick={() => void discard()}
            >
              <Trash2 size={13} aria-hidden /> Borrar borrador
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              className="btn btn-copper btn-sm"
              data-testid="quote-save"
              disabled={busy != null || lines.length === 0 || snapshot == null}
              onClick={() => void save()}
            >
              {busy === 'save' && (
                <Loader2 size={13} className="animate-spin" aria-hidden />
              )}
              Guardar
            </button>
          )}
          {!isNew && canAccept && !readOnly && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              data-testid="quote-accept"
              disabled={!canStartAccept}
              title={
                incomplete.length > 0
                  ? `Falta ${incomplete[0]?.missing} de «${incomplete[0]?.line.description}»`
                  : lines.length === 0
                    ? 'Agregá repuestos antes de aceptar'
                    : undefined
              }
              onClick={() => void startAccept()}
            >
              Aceptar
            </button>
          )}
        </div>
      </header>

      {!isNew && quote.status === 'accepted' && (
        <p
          role="status"
          data-testid="quote-accepted-note"
          className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[13px] text-(--color-ink-soft)"
        >
          Esta cotización ya fue aceptada y es de sólo lectura: sus repuestos
          están en el proyecto.{' '}
          <Link
            href={`${projectHref}${quote.itemIds.length ? `?resaltar=${quote.itemIds.join(',')}` : ''}`}
            className="font-medium text-(--color-copper-ink) hover:underline"
          >
            Ver los repuestos
          </Link>
        </p>
      )}
      {!isNew && quote.status === 'cancelled' && (
        <p
          role="status"
          className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[13px] text-(--color-ink-soft)"
        >
          Esta cotización está descartada y es de sólo lectura.
        </p>
      )}
      {!isNew && quote.status === 'draft' && !canWrite && (
        <p
          role="status"
          className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[13px] text-(--color-ink-soft)"
        >
          Sólo lectura: armar cotizaciones pide el permiso de cotizar repuestos.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="m-0 rounded-lg border border-(--color-rust) bg-(--color-rust-soft) px-3 py-2 text-[13px] text-(--color-rust-ink)"
        >
          {error}
        </p>
      )}

      <QuoteHeaderCard
        project={project}
        warehouse={{
          ...warehouses,
          value: warehouseId,
          onChange: readOnly ? null : setWarehouseId,
        }}
      />

      {snapshot == null ? (
        <QuoteCurrencyNotConfigured
          currency={currency}
          canConfigure={canConfigure}
        />
      ) : (
        <>
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1 space-y-6">
              {BLOCKS.map((block) => (
                <QuoteBlockSheet
                  key={block}
                  block={block}
                  currency={snapshot.currency}
                  lines={blockLines(block)}
                  views={blockViews(block)}
                  summary={summarizeBlock(blockViews(block))}
                  readOnly={readOnly}
                  typeOptions={typeOptions}
                  sizes={snapshot.boxSizes}
                  onPatch={patchLine}
                  onAdd={addLine}
                  onDelete={removeLine}
                />
              ))}
              {!readOnly && (
                <p className="m-0 text-[11px] text-(--color-ink-faint)">
                  Tab y Enter avanzan · Esc cancela · una fila nueva al final de
                  cada bloque · la logística y la caja muestran lo sugerido y se
                  pueden pisar (queda «modificado»).
                </p>
              )}
            </div>
            <QuoteReferenceAside snapshot={snapshot} placement="side" />
          </div>
          <QuoteReferenceAside snapshot={snapshot} placement="folded" />
        </>
      )}

      <QuoteAcceptDialog
        key={acceptOpen ? 'open' : 'closed'}
        open={acceptOpen}
        onClose={() => setAcceptOpen(false)}
        items={acceptItems}
        currency={currency}
        initialStates={acceptStates}
        onConfirm={confirmAccept}
      />
      {dialog}
    </div>
  )
}
