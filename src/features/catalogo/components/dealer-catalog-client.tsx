'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { parseAsString, useQueryState } from 'nuqs'
import { Handshake, Loader2, Plus, Search, X } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { useUrlState } from '@/hooks/use-url-state'
import { fetchDealerVehiclesPage } from '@/features/catalogo/queries/dealer-vehicles.client'
import {
  appendDealerPage,
  dealerSearchState,
  nextPageLimit,
  renderCapReached,
} from '@/features/catalogo/lib/dealer-list'
import { DEALER_VEHICLES_MIN_SEARCH } from '@/features/catalogo/lib/dealer-vehicle-limits'
import type {
  DealerStatus,
  DealerVehicleDetail,
  DealerVehicleRow,
} from '@/features/catalogo/types'
import { DealerVehicleCard } from './dealer-vehicle-card'
import { DealerQuickDrawer } from './dealer-quick-drawer'
import { DealerVehicleModal } from './dealer-vehicle-modal'

/** Lo que dejó el último pedido de la lista, con la consulta a la que pertenece. */
interface ListResult {
  query: string
  rows: DealerVehicleRow[]
  hasMore: boolean
  error: boolean
}

/**
 * Pestaña Dealer de `/vehiculos`: la lista de fichas, el drawer y el editor.
 *
 * **La lista se lee desde el navegador**, con la misma función que usará el
 * drawer del cotizador (`fetchDealerVehiclesPage`): un solo pedido por página,
 * «Cargar más» por cursor y, pasadas `DEALER_VEHICLES_RENDER_CAP` tarjetas, «afiná
 * la búsqueda» (nada se trunca en silencio ni se dibujan miles). Una lectura de
 * cliente no la alcanza ninguna revalidación, así que tras mutar se vuelve a pedir
 * con `refreshToken` (el caso (a)/(d) de `CLAUDE.md`).
 *
 * **El drawer lo lee el servidor** (la página, por `?dvid=`): así abre aunque la
 * ficha esté fuera de la primera página. Por eso `dvid` se escribe sin `shallow`.
 */
export function DealerCatalogClient({
  q,
  status,
  canManage,
  quoteReady,
  detail,
  missingId,
  detailFailed,
}: {
  q: string
  status: DealerStatus
  canManage: boolean
  quoteReady?: boolean | undefined
  /** La ficha de `?dvid=`, ya leída por la página. */
  detail: DealerVehicleDetail | null
  /** El `?dvid=` que no resolvió a ninguna ficha (borrada, o un enlace viejo). */
  missingId: string | null
  /** La lectura de la ficha falló (no es lo mismo que «no existe»). */
  detailFailed: boolean
}) {
  const router = useRouter()
  const mode = dealerSearchState(q)
  const query = JSON.stringify({ q: q.trim(), status })

  const [result, setResult] = useState<ListResult | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const [more, setMore] = useState<'idle' | 'loading' | 'error'>('idle')
  // Cada pedido de la primera página invalida los «Cargar más» que quedaron en vuelo.
  const generation = useRef(0)

  useEffect(() => {
    if (mode === 'too-short') {
      return
    }
    generation.current += 1
    let active = true
    const limit = nextPageLimit(0)
    fetchDealerVehiclesPage({ q, status, limit })
      .then((fetched) => {
        if (active) {
          const page = appendDealerPage([], fetched, limit)
          setResult({ query, ...page, error: false })
          setMore('idle')
        }
      })
      .catch(() => {
        if (active) {
          setResult({ query, rows: [], hasMore: false, error: true })
        }
      })
    return () => {
      active = false
    }
    // `query` es la forma serializada de `q` + `status`.
  }, [mode, q, status, query, refreshToken])

  const current = result?.query === query ? result : null
  const rows = current?.rows ?? []
  const hasMore = current?.hasMore ?? false
  const loading = mode !== 'too-short' && current === null
  const capReached = renderCapReached(rows.length, hasMore)

  async function loadMore() {
    const last = rows[rows.length - 1]
    const limit = nextPageLimit(rows.length)
    if (!last || limit === 0) {
      return
    }
    const mine = generation.current
    setMore('loading')
    try {
      const fetched = await fetchDealerVehiclesPage({
        q,
        status,
        after: last,
        limit,
      })
      if (mine !== generation.current) {
        return
      }
      setResult((prev) => {
        if (!prev || prev.query !== query) {
          return prev
        }
        const page = appendDealerPage(prev.rows, fetched, limit)
        return { ...prev, ...page }
      })
      setMore('idle')
    } catch {
      if (mine === generation.current) {
        setMore('error')
      }
    }
  }

  // ── El drawer: `?dvid=` ──
  const [dvid, setDvid] = useQueryState(
    'dvid',
    parseAsString.withOptions({
      history: 'push',
      shallow: false,
      scroll: false,
      clearOnDefault: true,
    }),
  )
  const shown = detail && detail.vehicle.id === dvid ? detail : null
  const drawerOpen = dvid != null && missingId !== dvid && !detailFailed

  // Una ficha que acabo de borrar con el drawer abierto no es «una ficha que no
  // existe»: la página revalidada todavía trae el `dvid` viejo.
  const justDeleted = useRef<string | null>(null)
  const [missingNotice, setMissingNotice] = useState(false)
  useEffect(() => {
    if (missingId && missingId !== justDeleted.current) {
      setMissingNotice(true)
    }
    if (missingId) {
      void setDvid(null)
    }
  }, [missingId, setDvid])

  // ── El editor ──
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<DealerVehicleDetail | null>(null)

  // `?nuevo=1` (el «+» de la fila de búsqueda) abre el alta; mismo contrato y
  // mismo motivo del ref que `OfficeCatalogClient`.
  const [nuevoParam, setNuevoParam] = useUrlState('nuevo', {
    history: 'push',
  })
  const openedViaUrl = useRef(false)
  useEffect(() => {
    if (canManage && nuevoParam === '1') {
      openedViaUrl.current = true
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEditing(null)
      setEditorOpen(true)
      void setDvid(null)
    } else if (openedViaUrl.current && nuevoParam !== '1') {
      openedViaUrl.current = false
      setEditorOpen(false)
    }
  }, [canManage, nuevoParam, setDvid])

  function closeEditor() {
    openedViaUrl.current = false
    setEditorOpen(false)
    setEditing(null)
    if (nuevoParam) {
      setNuevoParam(null)
    }
  }

  function refreshList() {
    setRefreshToken((t) => t + 1)
  }

  const searching = mode === 'search'

  return (
    <div className="space-y-4">
      {missingNotice && (
        <div
          role="alert"
          data-testid="dealer-missing-notice"
          className="flex items-start justify-between gap-3 rounded border border-(--color-line-strong) bg-(--color-surface-2) px-3 py-2 text-sm"
        >
          <span>Esa ficha ya no existe: se borró o el enlace es viejo.</span>
          <button
            type="button"
            onClick={() => setMissingNotice(false)}
            aria-label="Cerrar el aviso"
            className="shrink-0 text-(--color-ink-faint) hover:text-(--color-ink)"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {detailFailed && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust-ink)"
        >
          <span>No se pudo abrir la ficha.</span>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="btn btn-secondary btn-sm"
          >
            Reintentar
          </button>
        </div>
      )}

      {mode === 'too-short' ? (
        <EmptyState
          icon={<Search size={32} />}
          title="Escribí al menos 3 letras"
          description={`La búsqueda empieza con ${DEALER_VEHICLES_MIN_SEARCH} letras: por título, marca, modelo, VIN o dealer.`}
        />
      ) : loading ? (
        <p className="py-12 text-center text-sm text-(--color-ink-faint)">
          <Loader2 size={15} className="mr-1 inline animate-spin" />
          Cargando fichas…
        </p>
      ) : current?.error ? (
        <div
          role="alert"
          data-testid="dealer-list-error"
          className="flex flex-wrap items-center justify-between gap-3 rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust-ink)"
        >
          <span>No se pudieron cargar las fichas dealer.</span>
          <button
            type="button"
            onClick={refreshList}
            className="btn btn-secondary btn-sm"
          >
            Reintentar
          </button>
        </div>
      ) : rows.length === 0 ? (
        searching ? (
          <EmptyState
            icon={<Search size={32} />}
            title="Sin resultados"
            description={`Ninguna ficha dealer coincide con «${q.trim()}».`}
          />
        ) : (
          <EmptyState
            icon={<Handshake size={32} />}
            title={
              status === 'archived'
                ? 'No hay fichas archivadas'
                : 'Todavía no hay fichas dealer'
            }
            description={
              status === 'archived'
                ? 'Las fichas que archives van a aparecer acá.'
                : canManage
                  ? 'Cargá la primera ficha de un auto de dealer para poder cotizarlo.'
                  : 'Todavía no hay fichas cargadas en este catálogo.'
            }
            action={
              canManage && status !== 'archived' ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null)
                    setEditorOpen(true)
                  }}
                  className="btn btn-copper btn-sm gap-1"
                >
                  <Plus size={15} /> Nueva ficha
                </button>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-6">
            {rows.map((v) => (
              <DealerVehicleCard
                key={v.id}
                vehicle={v}
                onOpen={() => void setDvid(v.id)}
              />
            ))}
          </div>

          <div className="flex flex-col items-center gap-2 pt-2">
            {capReached ? (
              <p
                data-testid="dealer-refine-search"
                className="text-center text-sm text-(--color-ink-soft)"
              >
                Hay más fichas: afiná la búsqueda.
              </p>
            ) : hasMore ? (
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={more === 'loading'}
                className="btn btn-secondary btn-sm gap-1.5"
              >
                {more === 'loading' && (
                  <Loader2 size={14} className="animate-spin" />
                )}
                {more === 'error' ? 'Reintentar' : 'Cargar más'}
              </button>
            ) : null}
            {more === 'error' && (
              <p role="alert" className="text-xs text-(--color-rust-ink)">
                No se pudieron cargar más fichas.
              </p>
            )}
            <p className="text-xs text-(--color-ink-faint)">
              {rows.length} {rows.length === 1 ? 'ficha' : 'fichas'} a la vista
              {hasMore ? ' · hay más' : ''}
            </p>
          </div>
        </>
      )}

      <DealerQuickDrawer
        open={drawerOpen}
        detail={shown}
        onClose={() => void setDvid(null)}
        tabParam="dtab"
        quoteReady={quoteReady}
        canManage={canManage}
        onEdit={
          shown
            ? () => {
                setEditing(shown)
                setEditorOpen(true)
              }
            : undefined
        }
        onChanged={refreshList}
        onDeleted={(id) => {
          justDeleted.current = id
          refreshList()
        }}
      />

      {editorOpen && (
        <DealerVehicleModal
          detail={editing}
          onClose={closeEditor}
          // La ficha nueva queda arriba de la lista, sin elegir ni abrir.
          onSaved={refreshList}
        />
      )}
    </div>
  )
}
