'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import type {
  LeadSafe,
  LeadTag,
  PipelineStage,
  PipelineTransition,
} from '@/types/database'
import { LeadQuickDrawer } from '@/features/leads/components/lead-quick-drawer'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import {
  fetchLeadFull,
  fetchLeadTags,
} from '@/features/leads/queries/lead-detail.client'
import { LeadListCard } from '@/features/leads/components/lead-list-card'
import type { OppForBoard } from '../types'
import { oppToLeadCardVM } from '../lib/opp-to-lead-card-vm'

type ActionResult = { ok?: boolean; error?: string }

// ── Board ─────────────────────────────────────────────────────────────────────

export function OpportunitiesBoard({
  opportunities,
  stages,
  transitions,
  onChangeStage,
  isAdmin,
  currentProfileId,
}: {
  opportunities: OppForBoard[]
  stages: PipelineStage[]
  transitions: PipelineTransition[]
  onChangeStage: (
    oppId: string,
    toStageId: string,
    note: string | null,
  ) => Promise<ActionResult>
  isAdmin: boolean
  currentProfileId: string
}) {
  const router = useRouter()
  // Optimistic mirror of the server-provided opportunities. `router.refresh()`
  // can coalesce a second consecutive refresh against the server action's own
  // revalidation, so the props stop updating after the first move even though
  // the DB keeps changing. We update this locally on every move and re-sync
  // whenever fresh props arrive.
  const [opps, setOpps] = useState(opportunities)
  const [prevOpps, setPrevOpps] = useState(opportunities)
  if (prevOpps !== opportunities) {
    // Fresh server props arrived — re-sync the optimistic mirror. Adjusting
    // state during render (rather than in an effect) is the recommended pattern.
    setPrevOpps(opportunities)
    setOpps(opportunities)
  }
  const [dragging, setDragging] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Detalle del lead: la tarjeta solo tiene el id, así que la fila completa y
  // las etiquetas se cargan al abrir el drawer (no en la carga del board).
  const [selectedLead, setSelectedLead] = useState<LeadSafe | null>(null)
  const [leadTags, setLeadTags] = useState<LeadTag[]>([])
  const [loadingLead, setLoadingLead] = useState<string | null>(null)
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('lead')

  // El botón de tachado ya se basta solo para su propio ícono (estado
  // optimista interno), pero el fondo/línea tachada de la card leen
  // `opp.isStruckByMe` de este estado — sin este patch quedarían
  // desactualizados hasta el próximo `router.refresh()`.
  function patchOppStruck(leadId: string, struck: boolean) {
    setOpps((prev) =>
      prev.map((o) =>
        o.leadId === leadId ? { ...o, isStruckByMe: struck } : o,
      ),
    )
  }

  // `LeadListCard` llama a `AddFollowUp` con `refresh={false}` internamente:
  // depende de que el padre parchee el estado local, no hace `router.refresh()`.
  function patchOppFollowUp(
    leadId: string,
    patch: Pick<
      LeadSafe,
      'last_follow_up_at' | 'last_follow_up_summary' | 'last_follow_up_type'
    >,
  ) {
    setOpps((prev) =>
      prev.map((o) =>
        o.leadId === leadId
          ? {
              ...o,
              lastFollowUpAt: patch.last_follow_up_at,
              lastFollowUpSummary: patch.last_follow_up_summary,
              lastFollowUpType: patch.last_follow_up_type,
            }
          : o,
      ),
    )
  }

  const freeMovement = transitions.length === 0

  function isDropAllowed(opp: OppForBoard, toStageId: string): boolean {
    if (opp.stage_id === toStageId) {
      return false
    }
    if (freeMovement) {
      return true
    }
    return transitions.some(
      (t) => t.from_stage_id === opp.stage_id && t.to_stage_id === toStageId,
    )
  }

  async function moveTo(oppId: string, toStageId: string) {
    setBusy(oppId)
    setError(null)
    // Optimistic move so the UI reflects the change immediately and stays
    // correct even if the subsequent refresh is a no-op.
    setOpps((prev) =>
      prev.map((o) => (o.id === oppId ? { ...o, stage_id: toStageId } : o)),
    )
    const res = await onChangeStage(oppId, toStageId, null)
    setBusy(null)
    if (res.error) {
      setError(res.error)
      setOpps(opportunities) // revert to server truth
      return
    }
    router.refresh()
  }

  async function openLead(leadId: string) {
    markVisited('lead', leadId)
    setLoadingLead(leadId)
    setError(null)
    const [lead, tags] = await Promise.all([
      fetchLeadFull(leadId),
      fetchLeadTags(),
    ])
    setLoadingLead(null)
    if (!lead) {
      setError('No se pudo cargar el lead.')
      return
    }
    setLeadTags(tags)
    setSelectedLead(lead)
  }

  const byStage = new Map<string, OppForBoard[]>(stages.map((s) => [s.id, []]))
  for (const opp of opps) {
    if (!byStage.has(opp.stage_id)) {
      byStage.set(opp.stage_id, [])
    }
    byStage.get(opp.stage_id)!.push(opp)
  }

  return (
    <div className="space-y-3">
      {error && (
        <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
          {error}
        </p>
      )}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {stages.map((stage) => {
          const cards = byStage.get(stage.id) ?? []
          const isWon = stage.is_won
          const isLost = stage.is_lost
          const borderColor = isWon
            ? '#22c55e'
            : isLost
              ? '#ef4444'
              : (stage.color ?? 'var(--color-line)')
          const dotColor = isWon
            ? '#22c55e'
            : isLost
              ? '#ef4444'
              : (stage.color ?? 'var(--color-ink-faint)')

          return (
            <div
              key={stage.id}
              className="flex w-64 shrink-0 flex-col rounded-xl border border-(--color-line) bg-(--color-surface-2)"
              onDragOver={(e) => e.preventDefault()}
              onDrop={async (e) => {
                e.preventDefault()
                const oppId = e.dataTransfer.getData('oppId')
                if (!oppId) {
                  return
                }
                const opp = opps.find((o) => o.id === oppId)
                if (!opp) {
                  return
                }
                if (!isDropAllowed(opp, stage.id)) {
                  setError(
                    'Movimiento no permitido por las reglas de transición.',
                  )
                  setDragging(null)
                  return
                }
                setDragging(null)
                await moveTo(oppId, stage.id)
              }}
            >
              {/* Column header */}
              <div
                className="flex items-center gap-2 rounded-t-xl border-b border-(--color-line) px-3 py-2.5"
                style={{ borderTopColor: borderColor, borderTopWidth: 3 }}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: dotColor }}
                />
                <span className="flex-1 truncate text-sm font-semibold">
                  {stage.name}
                </span>
                <span className="rounded-full bg-(--color-surface) px-1.5 py-0.5 text-[11px] font-medium text-(--color-ink-faint)">
                  {cards.length}
                </span>
                {isWon && (
                  <span className="rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-medium text-green-700">
                    Ganada
                  </span>
                )}
                {isLost && (
                  <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-700">
                    Perdida
                  </span>
                )}
              </div>

              {/* Cards */}
              <div
                className="flex flex-col gap-2 overflow-y-auto p-2"
                style={{ maxHeight: '70vh' }}
              >
                {cards.length === 0 ? (
                  <p className="py-4 text-center text-xs text-(--color-ink-faint)">
                    Vacío
                  </p>
                ) : (
                  cards.map((opp) => {
                    const isBusy = busy === opp.id
                    const isLoading = loadingLead === opp.leadId
                    const isDragging = dragging === opp.id
                    // La policy `opportunities: editar` sigue exigiendo
                    // `advisor_id = auth.uid()`, pero la de lectura es más
                    // amplia: un asesor ve en el tablero oportunidades de sus
                    // leads asignadas a otro. Arrastrarlas fallaría contra la
                    // RLS, así que no se dejan arrastrar. `opp.canWriteLead`
                    // además cierra, en la app, el bypass de admin/owner
                    // sobre un lead ajeno (ver docs/DECISIONES.md, 2026-09-06).
                    const canDrag =
                      opp.canWriteLead &&
                      (isAdmin || opp.advisor_id === currentProfileId)

                    const visitedAt = visited.at('lead', opp.leadId)

                    return (
                      <div
                        key={opp.id}
                        draggable={canDrag}
                        onDragStart={(e) => {
                          if (!canDrag) {
                            e.preventDefault()
                            return
                          }
                          e.dataTransfer.setData('oppId', opp.id)
                          setDragging(opp.id)
                        }}
                        onDragEnd={() => setDragging(null)}
                        className={`relative ${isDragging ? 'opacity-40' : ''}`}
                      >
                        {(isBusy || isLoading) && (
                          <Loader2
                            size={12}
                            className="absolute top-2.5 right-2.5 z-10 animate-spin text-(--color-copper)"
                          />
                        )}
                        <LeadListCard
                          compact
                          vm={oppToLeadCardVM(opp, {
                            isVisited: visitedAt != null,
                            visitedAt,
                            isLastVisited:
                              visitedAt != null && visitedAt === lastVisitedAt,
                          })}
                          onOpen={() => openLead(opp.leadId)}
                          onStrikeToggled={(struck) =>
                            patchOppStruck(opp.leadId, struck)
                          }
                          onFollowUpAdded={(patch) =>
                            patchOppFollowUp(opp.leadId, patch)
                          }
                        />
                        {/* Título propio de la oportunidad — no tiene análogo en
                            `LeadCardVM`, es dominio de oportunidad/pipeline. */}
                        {opp.title && (
                          <p className="mt-1 truncate px-1 text-xs text-(--color-ink-faint)">
                            {opp.title}
                          </p>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )
        })}
      </div>

      <LeadQuickDrawer
        lead={selectedLead}
        tags={leadTags}
        creatorName={undefined}
        isAdmin={isAdmin}
        currentProfileId={currentProfileId}
        onClose={() => setSelectedLead(null)}
      />
    </div>
  )
}
