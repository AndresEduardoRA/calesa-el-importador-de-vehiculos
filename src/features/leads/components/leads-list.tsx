'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useUrlState } from '@/hooks/use-url-state'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import { LeadQuickDrawer } from '@/features/leads/components/lead-quick-drawer'
import { LeadListCard } from '@/features/leads/components/lead-list-card'
import { loadLeadsUpToPage, loadMoreLeads } from '@/features/leads/actions'
import {
  buildLeadsFilterKey,
  LEAD_FILTER_PARAMS,
  LEAD_STRUCK_FILTER_VALUES,
} from '@/features/leads/lib/leads-filter-schema'
import { toLeadCardVM } from '@/features/leads/lib/lead-card-vm'
import {
  saveListPosition,
  takeListPosition,
  type SavedListPosition,
} from '@/features/leads/lib/list-scroll-restore'
import type { FilterSearchParams } from '@/lib/filter-params'
import type { LeadSafe, LeadTag } from '@/types/database'

/**
 * Distancia a la que se pide el lote siguiente. Con un margen generoso el lote
 * suele estar en pantalla antes de que el usuario llegue al fondo, que es lo
 * que separa una carga progresiva de un "cargar más" disfrazado.
 */
const PRELOAD_MARGIN = '600px'

/** Todo lo que se acumula lote a lote. */
interface Accumulated {
  leads: LeadSafe[]
  oppCounts: Map<string, number>
  lastQuoteAmounts: Map<string, number>
  creatorNames: Map<string, string>
  tagsByLead: Map<string, LeadTag[]>
  page: number
  total: number
  hasMore: boolean
}

export function LeadsListClient({
  initialLeads,
  initialTotal,
  initialHasMore,
  initialOppCounts,
  initialLastQuoteAmounts,
  initialCreatorNames,
  initialTagsByLead,
  searchParams,
  isAdmin,
  currentProfileId,
}: {
  initialLeads: LeadSafe[]
  initialTotal: number
  initialHasMore: boolean
  initialOppCounts: Map<string, number>
  initialLastQuoteAmounts: Map<string, number>
  initialCreatorNames: Map<string, string>
  initialTagsByLead: Map<string, LeadTag[]>
  /** searchParams crudos: viajan de vuelta al servidor por cada lote. */
  searchParams: FilterSearchParams
  isAdmin: boolean
  currentProfileId: string
}) {
  const first = useCallback(
    (): Accumulated => ({
      leads: initialLeads,
      oppCounts: initialOppCounts,
      lastQuoteAmounts: initialLastQuoteAmounts,
      creatorNames: initialCreatorNames,
      tagsByLead: initialTagsByLead,
      page: 1,
      total: initialTotal,
      hasMore: initialHasMore,
    }),
    [
      initialLeads,
      initialOppCounts,
      initialLastQuoteAmounts,
      initialCreatorNames,
      initialTagsByLead,
      initialTotal,
      initialHasMore,
    ],
  )

  const [acc, setAcc] = useState<Accumulated>(first)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

  // Cada render del servidor (cambio de filtro/orden/búsqueda, o el
  // `router.refresh()` de una mutación) entrega un `initialLeads` nuevo: es la
  // señal de que lo acumulado ya no corresponde. El reset va **durante el
  // render** —no en un efecto— para no pintar un fotograma con la lista vieja.
  const [prevInitial, setPrevInitial] = useState(initialLeads)
  if (initialLeads !== prevInitial) {
    setPrevInitial(initialLeads)
    setAcc(first())
    setLoading(false)
    setFailed(false)
  }

  // Generación de la lista en vuelo: descarta la respuesta de un lote que
  // salió antes de un reset y volvió después. La generación **es la identidad
  // de `initialLeads`** —lo mismo que dispara el reset— y no un contador que
  // se incrementa al montar: un `useEffect(…, [prevInitial])` también corre en
  // el montaje, y con la doble invocación de StrictMode movía el contador
  // entre el momento en que el salto de restore capturaba su generación y el
  // momento en que respondía. El salto se descartaba a sí mismo y, como el
  // `setLoading(false)` del `.finally()` está guardado por la misma
  // comparación, `loading` quedaba pegado en `true`, `armed` en `false` y el
  // scroll infinito, muerto. Comparando identidades eso no puede pasar: el
  // montaje (una o dos veces) siempre observa el mismo objeto.
  const genRef = useRef(initialLeads)
  useEffect(() => {
    genRef.current = initialLeads
  }, [initialLeads])

  const nextPage = acc.page + 1
  const loadMore = useCallback(() => {
    setFailed(false)
    setLoading(true)
    const gen = genRef.current
    void loadMoreLeads(searchParams, nextPage)
      .then((batch) => {
        if (gen !== genRef.current) {
          return
        }
        setAcc((prev) => {
          // Con paginación por offset una fila insertada entre lotes puede
          // repetirse: se descarta por id en vez de duplicar la card.
          const seen = new Set(prev.leads.map((l) => l.id))
          return {
            leads: [
              ...prev.leads,
              ...batch.leads.filter((l) => !seen.has(l.id)),
            ],
            oppCounts: new Map([...prev.oppCounts, ...batch.oppCounts]),
            lastQuoteAmounts: new Map([
              ...prev.lastQuoteAmounts,
              ...batch.lastQuoteAmounts,
            ]),
            creatorNames: new Map([
              ...prev.creatorNames,
              ...batch.creatorNames,
            ]),
            tagsByLead: new Map([...prev.tagsByLead, ...batch.tagsByLead]),
            page: nextPage,
            total: batch.total,
            hasMore: batch.hasMore,
          }
        })
      })
      .catch(() => {
        if (gen === genRef.current) {
          // Sin esto, un fallo de red o de RLS se vería igual que "no hay más".
          setFailed(true)
        }
      })
      .finally(() => {
        if (gen === genRef.current) {
          setLoading(false)
        }
      })
  }, [searchParams, nextPage])

  // El centinela dispara el lote siguiente al entrar en el margen de precarga.
  // Se observa un elemento (y no el scroll de un contenedor, como hace
  // `SearchCombobox`) porque este listado scrollea con la ventana.
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const armed = acc.hasMore && !loading && !failed
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !armed) {
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadMore()
        }
      },
      { rootMargin: `${PRELOAD_MARGIN} 0px` },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [armed, loadMore])

  // Qué lead está abierto vive en la URL (`?lead=`): volver desde el menú o
  // recargar reabre el mismo detalle.
  const [selectedId, setSelectedId] = useUrlState('lead', { history: 'push' })
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('lead')
  const selected = selectedId
    ? (acc.leads.find((l) => l.id === selectedId) ?? null)
    : null

  // El id puede quedar huérfano al cambiar de filtro.
  useEffect(() => {
    if (selectedId && !selected) {
      setSelectedId(null)
    }
  }, [selectedId, selected, setSelectedId])

  // Identifica la vista (filtros/orden/búsqueda) para no restaurar una
  // posición guardada bajo otra combinación de filtros.
  const filterKey = useMemo(
    () => buildLeadsFilterKey(searchParams),
    [searchParams],
  )

  // Parchea una fila acumulada in-place, sin `router.refresh()`: mismo
  // criterio que el favorito, para no tirar el acumulador de scroll infinito
  // por un cambio que no necesita releer el lote entero del servidor.
  const patchLead = useCallback((leadId: string, patch: Partial<LeadSafe>) => {
    setAcc((prev) => ({
      ...prev,
      leads: prev.leads.map((l) => (l.id === leadId ? { ...l, ...patch } : l)),
    }))
  }, [])

  const struckParam = searchParams[LEAD_FILTER_PARAMS.struck]
  const hideStruckActive = struckParam === LEAD_STRUCK_FILTER_VALUES.hide
  const onlyStruckActive = struckParam === LEAD_STRUCK_FILTER_VALUES.only

  // Refleja "tachados al final" localmente, sin esperar un reload: mismo
  // orden que aplica `getLeadsList` en el servidor. Con "ocultar tachados"
  // activo, tachar saca la fila de la vista; con "solo tachados" activo,
  // destachar la saca — en vez de quedar visible contradiciendo el filtro
  // hasta el próximo reload.
  const onStrikeToggled = useCallback(
    (leadId: string, struck: boolean) => {
      setAcc((prev) => {
        const dropsFromView =
          (struck && hideStruckActive) || (!struck && onlyStruckActive)
        if (dropsFromView) {
          return {
            ...prev,
            leads: prev.leads.filter((l) => l.id !== leadId),
            total: Math.max(0, prev.total - 1),
          }
        }
        const patched = prev.leads.map((l) =>
          l.id === leadId ? { ...l, is_struck_by_me: struck } : l,
        )
        const sorted = [...patched].sort(
          (a, b) => Number(a.is_struck_by_me) - Number(b.is_struck_by_me),
        )
        return { ...prev, leads: sorted }
      })
    },
    [hideStruckActive, onlyStruckActive],
  )

  // Al volver de "Ver página completa" (ver `lead-quick-drawer`), restaura el
  // lote y el scroll donde el usuario los dejó. El objetivo se lee una sola
  // vez, durante el primer render (mismo recurso que el reset de `acc` más
  // arriba), y vive en un ref: es un evento que se consume una vez, no estado
  // que deba disparar un render propio.
  const restoreTargetRef = useRef<SavedListPosition | null | undefined>(
    undefined,
  )
  if (restoreTargetRef.current === undefined) {
    restoreTargetRef.current = takeListPosition(filterKey)
  }
  useEffect(() => {
    const restoreTarget = restoreTargetRef.current
    restoreTargetRef.current = null
    if (!restoreTarget) {
      return
    }
    // Cerrar el drawer es lo PRIMERO, y pasa aunque no haya salto que hacer o
    // aunque el salto falle. Se llega acá volviendo de la página completa de
    // ese mismo lead: el drawer se reabre solo porque `?lead=` sigue en la URL
    // (`useUrlState` lo escribe con `shallow: true`, así que la navegación de
    // vuelta lo trae intacto), muestra por segunda vez lo que el usuario
    // acaba de cerrar y —lo que de verdad rompe— `Drawer` bloquea el scroll
    // del body: sin esto la ventana no scrollea, el centinela nunca entra en
    // viewport y el listado se queda sin cargar un lote más.
    setSelectedId(null)
    if (restoreTarget.page <= 1) {
      return
    }
    // El objetivo ya se consumió arriba, antes del `await`: un solo intento,
    // nunca un loop ni un reintento automático si algo sale mal.
    const gen = genRef.current
    setFailed(false)
    setLoading(true)
    void loadLeadsUpToPage(searchParams, restoreTarget.page)
      .then((batch) => {
        if (gen !== genRef.current) {
          return
        }
        setAcc({
          leads: batch.leads,
          oppCounts: new Map(batch.oppCounts),
          lastQuoteAmounts: new Map(batch.lastQuoteAmounts),
          creatorNames: new Map(batch.creatorNames),
          tagsByLead: new Map(batch.tagsByLead),
          page: batch.page,
          total: batch.total,
          hasMore: batch.hasMore,
        })
        const leadId = restoreTarget.leadId
        // Si el lead ya no está en el rango traído (se borró, o el filtro/
        // orden cambiaron mientras tanto), no hay nada que scrollear: el
        // listado se queda en el estado fresco que trajo el salto.
        if (batch.leads.some((l) => l.id === leadId)) {
          requestAnimationFrame(() => {
            document
              .querySelector(`[data-lead-id="${CSS.escape(leadId)}"]`)
              ?.scrollIntoView({ block: 'center' })
          })
        }
      })
      .catch(() => {
        if (gen === genRef.current) {
          // Sin esto, un fallo de red se vería igual que "no hay más" — y lo
          // ya renderizado (el `initialLeads` del SSR) sigue en pantalla.
          setFailed(true)
        }
      })
      .finally(() => {
        if (gen === genRef.current) {
          setLoading(false)
        }
      })
    // Deliberadamente `[]`: es un salto de una sola vez al montar, no un
    // efecto que deba repetirse si cambian `searchParams`/`genRef`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <div className="grid gap-3">
        {acc.leads.map((lead) => {
          const visitedAt = visited.at('lead', lead.id)
          const vm = toLeadCardVM(lead, {
            openOpportunities: acc.oppCounts.get(lead.id) ?? 0,
            lastQuoteAmountUsd: acc.lastQuoteAmounts.get(lead.id) ?? null,
            creatorName: acc.creatorNames.get(lead.created_by) ?? null,
            tags: acc.tagsByLead.get(lead.id) ?? [],
            isVisited: visitedAt != null,
            visitedAt,
            isLastVisited: visitedAt != null && visitedAt === lastVisitedAt,
            isAdmin,
            currentProfileId,
          })
          return (
            <LeadListCard
              key={lead.id}
              vm={vm}
              onOpen={() => {
                markVisited('lead', lead.id)
                setSelectedId(lead.id)
              }}
              onStrikeToggled={(struck) => onStrikeToggled(lead.id, struck)}
              onFollowUpAdded={(patch) => patchLead(lead.id, patch)}
              onTypeChanged={(type) => patchLead(lead.id, { type })}
            />
          )
        })}
      </div>

      {/* Centinela: fuera del grid para que no cuente como una card más. */}
      <div ref={sentinelRef} aria-hidden className="h-px" />

      <div className="flex flex-col items-center gap-2 py-4 text-sm">
        <p className="text-(--color-ink-faint)">
          {acc.leads.length} de {acc.total}
        </p>
        {failed && (
          <p className="text-(--color-rust)">
            No se pudieron cargar más leads.
          </p>
        )}
        {loading && (
          <span className="flex items-center gap-2 text-(--color-ink-faint)">
            <Loader2 size={14} className="animate-spin" /> Cargando…
          </span>
        )}
        {/* Respaldo del centinela: sirve al teclado y a cualquier caso en que
            el observador no llegue a dispararse (lista más corta que el
            viewport, scroll dentro de un contenedor, etc.). */}
        {acc.hasMore && !loading && (
          <button
            type="button"
            onClick={loadMore}
            className="btn btn-ghost btn-sm"
          >
            {failed ? 'Reintentar' : 'Cargar más'}
          </button>
        )}
      </div>

      <LeadQuickDrawer
        lead={selected}
        tags={selected ? (acc.tagsByLead.get(selected.id) ?? []) : []}
        creatorName={
          selected ? acc.creatorNames.get(selected.created_by) : undefined
        }
        isAdmin={isAdmin}
        currentProfileId={currentProfileId}
        onClose={() => setSelectedId(null)}
        tabParam="ltab"
        onNavigateFull={
          selected
            ? () =>
                saveListPosition({
                  leadId: selected.id,
                  page: acc.page,
                  filterKey,
                })
            : undefined
        }
      />
    </>
  )
}
