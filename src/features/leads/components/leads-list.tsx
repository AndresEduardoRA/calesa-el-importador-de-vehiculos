'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Phone, PhoneOff } from 'lucide-react'
import { useUrlState } from '@/hooks/use-url-state'
import { LeadOriginBadge } from '@/features/leads/components/lead-origin-badge'
import { Card, LeadTypeBadge } from '@/components/ui/ui'
import { TagPill } from '@/components/ui/tag-pill'
import {
  VisitedBadgeSlot,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import {
  struckCardClass,
  struckTitleClass,
} from '@/components/ui/strikethrough'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import { LeadQuickDrawer } from '@/features/leads/components/lead-quick-drawer'
import { LeadFavoriteButton } from '@/features/leads/components/lead-favorite-button'
import { LeadStrikethroughButton } from '@/features/leads/components/lead-strikethrough-button'
import { LeadCardFollowUpPreview } from '@/features/leads/components/lead-card-follow-up-preview'
import { AddFollowUp } from '@/features/leads/components/lead-detail'
import { addFollowUp, loadMoreLeads } from '@/features/leads/actions'
import { LEAD_FILTER_PARAMS } from '@/features/leads/lib/leads-filter-schema'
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
      creatorNames: initialCreatorNames,
      tagsByLead: initialTagsByLead,
      page: 1,
      total: initialTotal,
      hasMore: initialHasMore,
    }),
    [
      initialLeads,
      initialOppCounts,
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

  // Contador de generación: descarta la respuesta de un lote que salió antes
  // de un reset y volvió después. Mismo recurso que `SearchCombobox`.
  const genRef = useRef(0)
  useEffect(() => {
    genRef.current++
  }, [prevInitial])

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
  const filterKey = useMemo(() => JSON.stringify(searchParams), [searchParams])

  // Parchea una fila acumulada in-place, sin `router.refresh()`: mismo
  // criterio que el favorito, para no tirar el acumulador de scroll infinito
  // por un cambio que no necesita releer el lote entero del servidor.
  const patchLead = useCallback((leadId: string, patch: Partial<LeadSafe>) => {
    setAcc((prev) => ({
      ...prev,
      leads: prev.leads.map((l) => (l.id === leadId ? { ...l, ...patch } : l)),
    }))
  }, [])

  const hideStruckActive = searchParams[LEAD_FILTER_PARAMS.hideStruck] === '1'

  // Refleja "tachados al final" localmente, sin esperar un reload: mismo
  // orden que aplica `getLeadsList` en el servidor. Si el filtro "ocultar
  // tachados" está activo, la fila se saca de la vista en vez de quedar
  // visible contradiciendo el filtro hasta el próximo reload.
  const onStrikeToggled = useCallback(
    (leadId: string, struck: boolean) => {
      setAcc((prev) => {
        if (struck && hideStruckActive) {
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
    [hideStruckActive],
  )

  // Al volver de "Ver página completa" (ver `lead-quick-drawer`), restaura el
  // lote y el scroll donde el usuario los dejó. Se lee una sola vez, durante
  // el primer render (mismo recurso que el reset de `acc` más arriba), y vive
  // en un ref: es un evento que se consume una vez, no estado que deba
  // disparar un render propio.
  const restoreTargetRef = useRef<SavedListPosition | null | undefined>(
    undefined,
  )
  if (restoreTargetRef.current === undefined) {
    restoreTargetRef.current = takeListPosition(filterKey)
  }
  useEffect(() => {
    const restoreTarget = restoreTargetRef.current
    if (!restoreTarget) {
      return
    }
    const target = acc.leads.find((l) => l.id === restoreTarget.leadId)
    if (target) {
      const leadId = target.id
      requestAnimationFrame(() => {
        document
          .querySelector(`[data-lead-id="${CSS.escape(leadId)}"]`)
          ?.scrollIntoView({ block: 'center' })
      })
      restoreTargetRef.current = null
      return
    }
    if (acc.page < restoreTarget.page && acc.hasMore && !loading && !failed) {
      loadMore()
      return
    }
    // Ya no hay más lotes o falló la carga: no insistir con una posición que
    // puede no existir más.
    if (!acc.hasMore || failed) {
      restoreTargetRef.current = null
    }
  }, [acc, loading, failed, loadMore])

  return (
    <>
      <div className="grid gap-3">
        {acc.leads.map((lead) => {
          const openOpps = acc.oppCounts.get(lead.id) ?? 0
          const leadTags = acc.tagsByLead.get(lead.id) ?? []
          const visitedAt = visited.at('lead', lead.id)
          const isVisited = visitedAt != null
          return (
            <div
              key={lead.id}
              role="button"
              tabIndex={0}
              data-lead-id={lead.id}
              onClick={() => {
                markVisited('lead', lead.id)
                setSelectedId(lead.id)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  markVisited('lead', lead.id)
                  setSelectedId(lead.id)
                }
              }}
              className="w-full cursor-pointer text-left"
            >
              <Card
                className={`flex flex-col gap-3 p-4 transition-colors hover:border-(--color-copper) sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 ${struckCardClass(lead.is_struck_by_me, isVisited) || visitedCardClass(isVisited)}`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={visitedAt == null ? 'invisible' : undefined}
                    >
                      <VisitedDot />
                    </span>
                    <p
                      className={`truncate font-semibold ${struckTitleClass(lead.is_struck_by_me, isVisited) || visitedTitleClass(isVisited)}`}
                    >
                      {lead.full_name}
                    </p>
                    <LeadTypeBadge type={lead.type} />
                    <LeadOriginBadge
                      origin={lead.origin}
                      label={lead.origin_label}
                      color={lead.origin_color}
                      iconName={lead.origin_icon_name}
                      compact
                    />
                    {leadTags.map((tag) => (
                      <TagPill key={tag.id} tag={tag} className="px-2 py-0.5" />
                    ))}
                    {/* Neutro: es un contador, no un estado. El azul de marca
                        es el acento más pesado del tema y esta fila ya lleva
                        tipo, origen y etiquetas de color libre. */}
                    {openOpps > 0 && (
                      <span className="badge shrink-0">{openOpps} oport.</span>
                    )}
                    {lead.creator_seq != null && (
                      <span className="shrink-0 font-mono text-xs text-(--color-ink-faint)">
                        {isAdmin && lead.created_by !== currentProfileId
                          ? `${acc.creatorNames.get(lead.created_by) ?? '?'} #${lead.creator_seq}`
                          : `#${lead.creator_seq}`}
                      </span>
                    )}
                    <span className="shrink-0 font-mono text-xs text-(--color-ink-faint)">
                      {lead.id.slice(0, 8)}
                    </span>
                    <VisitedBadgeSlot
                      at={visitedAt}
                      last={visitedAt != null && visitedAt === lastVisitedAt}
                    />
                  </div>
                  <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-(--color-ink-soft)">
                    {lead.phone_visible ? (
                      <>
                        <Phone size={13} className="shrink-0" />{' '}
                        {lead.primary_phone}
                      </>
                    ) : (
                      <>
                        <PhoneOff size={13} className="shrink-0" />{' '}
                        {lead.primary_phone ?? 'Oculto'}
                      </>
                    )}
                    {(lead.city || lead.country) && (
                      <span className="truncate text-(--color-ink-faint)">
                        · {[lead.city, lead.country].filter(Boolean).join(', ')}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                  <div className="min-w-0 text-right">
                    <p className="text-xs text-(--color-ink-faint)">
                      Último seguimiento
                    </p>
                    <LeadCardFollowUpPreview
                      at={lead.last_follow_up_at}
                      summary={lead.last_follow_up_summary}
                      type={lead.last_follow_up_type}
                      className="justify-end text-sm"
                    />
                  </div>
                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <LeadFavoriteButton
                      leadId={lead.id}
                      initialFavorite={lead.is_favorite_by_me}
                    />
                    <LeadStrikethroughButton
                      leadId={lead.id}
                      initialStruck={lead.is_struck_by_me}
                      onToggled={(struck) => onStrikeToggled(lead.id, struck)}
                    />
                    <AddFollowUp
                      compact
                      refresh={false}
                      action={async (fd) => {
                        const res = await addFollowUp(lead.id, fd)
                        if (!res.error && res.followUp) {
                          patchLead(lead.id, {
                            last_follow_up_at: res.followUp.happened_at,
                            last_follow_up_summary: res.followUp.summary,
                            last_follow_up_type: res.followUp.type,
                          })
                        }
                        return res
                      }}
                    />
                  </div>
                </div>
              </Card>
            </div>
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
