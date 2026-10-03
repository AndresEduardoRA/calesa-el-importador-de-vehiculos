'use client'

import { Phone, PhoneOff } from 'lucide-react'
import { Card, LeadTypeBadge } from '@/components/ui/ui'
import { TagPill } from '@/components/ui/tag-pill'
import {
  struckCardClass,
  struckTitleClass,
} from '@/components/ui/strikethrough'
import { VisitedBadgeSlot } from '@/components/ui/visited'
import { fmtUsd, followUpTypeLabel } from '@/lib/utils'
import { LeadFavoriteButton } from '@/features/leads/components/lead-favorite-button'
import { LeadStageButton } from '@/features/leads/components/lead-stage-button'
import { LeadStrikethroughButton } from '@/features/leads/components/lead-strikethrough-button'
import { AddFollowUp } from '@/features/leads/components/lead-detail'
import { addFollowUp } from '@/features/leads/actions'
import type {
  LeadCardTemperature,
  LeadCardVM,
} from '@/features/leads/lib/lead-card-vm'
import type { LeadSafe, LeadType } from '@/types/database'

/**
 * Color del carril de decisión por temperatura. Mismo par (fondo `-soft` +
 * texto `-ink`) que `.badge-pine/copper/rust` en `globals.css`: los `-ink`
 * conmutan con el tema y el hue base no, así que como color de TEXTO va
 * siempre el `-ink`.
 *
 * `warm` usa la tríada copper y no ámbar a propósito: `--color-amber` existe
 * como hue suelto pero no tiene `-soft` ni `-ink`, así que no hay forma
 * accesible de pintar texto ámbar en los dos temas. El ámbar sí aparece más
 * abajo como relleno/borde del hover de favorito, que es uso legítimo del hue
 * base.
 *
 * `none` (nunca contactado) usa el mismo tono que `cold`: es el caso más
 * urgente de la lista, no uno neutro — un lead sin ningún seguimiento no es
 * "menos frío" que uno con 10 días sin contacto, es peor.
 */
const RAIL_TONE: Record<LeadCardTemperature, string> = {
  hot: 'bg-(--color-pine-soft) text-(--color-pine-ink)',
  warm: 'bg-(--color-copper-soft) text-(--color-copper-ink)',
  cold: 'bg-(--color-rust-soft) text-(--color-rust-ink)',
  none: 'bg-(--color-rust-soft) text-(--color-rust-ink)',
}

/** Ancho del carril cuando va al costado, y umbral del contenedor a partir del
 * cual deja de apilarse. Container query, no viewport: la misma card sirve al
 * listado ancho, al kanban angosto y al móvil. */
const RAIL_SIDE_CLASS =
  '@[560px]:w-[232px] @[560px]:shrink-0 @[560px]:shadow-[inset_1px_0_0_var(--color-line)]'

/** Área táctil de 44px sobre un botón de 32px visuales: el pseudo-elemento
 * agranda el blanco de click sin mover la caja pintada. */
const ICON_BUTTON_CLASS =
  "relative size-8 rounded-lg border border-(--color-line) after:absolute after:-inset-1.5 after:content-['']"

function pluralize(n: number, one: string, many: string): string {
  return n === 1 ? one : many
}

/**
 * Card de un lead en `/leads`, con la arquitectura de información "carril de
 * decisión": a la izquierda quién es y qué pasó (identidad → contacto →
 * historia → acciones secundarias), a la derecha un carril teñido con lo que
 * el vendedor usa para decidir a quién llamar (días sin contacto,
 * oportunidades abiertas, registrar seguimiento).
 *
 * Presentacional pura: qué mostrar lo decide `toLeadCardVM`
 * (`lib/lead-card-vm.ts`); acá sólo se decide layout y color.
 */
export function LeadListCard({
  vm,
  onOpen,
  onStrikeToggled,
  onFollowUpAdded,
  onTypeChanged,
  compact = false,
}: {
  vm: LeadCardVM
  onOpen: () => void
  onStrikeToggled: (struck: boolean) => void
  onFollowUpAdded: (
    patch: Pick<
      LeadSafe,
      'last_follow_up_at' | 'last_follow_up_summary' | 'last_follow_up_type'
    >,
  ) => void
  /** Opcional: el kanban de oportunidades pasa `compact`, que oculta el botón
   * que la dispararía, y su VM no trae `type`. */
  onTypeChanged?: ((type: LeadType) => void) | undefined
  /** Oculta la fila de contacto y las acciones secundarias — usado por el
   * kanban de oportunidades (`opportunities-board.tsx`), cuya columna angosta
   * ya fuerza el layout apilado y cuyos datos no incluyen todo lo que esas
   * filas necesitan. */
  compact?: boolean
}) {
  const { staleness, lastFollowUp, origin } = vm
  const days = staleness.daysSinceLastContact
  const openOpps = vm.pipeline.openOpportunities
  const lastQuoteAmountUsd = vm.pipeline.lastQuoteAmountUsd
  const visitedNotStruck = vm.viewer.seen && !vm.flags.struck

  return (
    <div
      role="button"
      tabIndex={0}
      data-lead-id={vm.identity.id}
      onClick={onOpen}
      onKeyDown={(e) => {
        // Sólo si el foco está en la card: los keydown de un modal o botón interno suben hasta acá.
        if (e.target !== e.currentTarget) {
          return
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      className="@container w-full cursor-pointer text-left"
    >
      <Card
        className={`flex flex-col overflow-hidden p-0 transition-colors hover:border-(--color-copper) @[560px]:flex-row ${struckCardClass(vm.flags.struck, vm.viewer.seen)}`}
        {...(visitedNotStruck
          ? {
              style: {
                borderColor:
                  'color-mix(in oklab, var(--color-visited) 60%, transparent)',
                backgroundColor:
                  'color-mix(in oklab, var(--color-visited) 12%, var(--color-card-bg))',
              },
            }
          : {})}
      >
        {/* ── Izquierda: quién es y qué pasó ───────────────────────────── */}
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
          {/* 1 · Identidad */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Se monta siempre y alterna `invisible`: si se montara sólo
                cuando corresponde, el nombre saltaría de lugar entre una card
                abierta y una sin abrir. */}
            <span className={vm.viewer.seen ? 'invisible' : undefined}>
              <span
                aria-hidden
                className="inline-block size-[7px] shrink-0 rounded-full bg-(--color-copper)"
              />
              <span className="sr-only">Sin abrir</span>
            </span>
            <p
              className={`truncate text-[18px] font-semibold tracking-[-0.01em] ${struckTitleClass(vm.flags.struck, vm.viewer.seen)}`}
            >
              {vm.identity.fullName}
            </p>
            {vm.stage && <LeadTypeBadge type={vm.stage.key} />}
            {origin.key && origin.label && origin.color && (
              <span
                title={origin.label}
                className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] tracking-[.08em] uppercase"
                style={{
                  color: origin.color,
                  background: `${origin.color}15`,
                }}
              >
                {origin.label.slice(0, 2)}
              </span>
            )}
            {vm.identity.code != null && (
              <span className="shrink-0 font-mono text-xs text-(--color-ink-faint)">
                {vm.identity.code}
              </span>
            )}
            <VisitedBadgeSlot
              at={vm.viewer.visitedAt}
              last={vm.viewer.isLast}
            />
            {vm.tags.map((tag) => (
              <TagPill
                key={tag.id}
                tag={{ name: tag.label, color: tag.color }}
                className="px-2 py-0.5"
              />
            ))}
          </div>

          {/* 2 · Contacto */}
          {!compact && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-[22px] gap-y-1 text-[13px] text-(--color-ink-soft)">
              <span className="flex items-center gap-1.5">
                {vm.contact.phoneVisible ? (
                  <Phone size={13} className="shrink-0" />
                ) : (
                  <PhoneOff size={13} className="shrink-0" />
                )}
                <span className="font-mono">
                  {vm.contact.phone ?? 'Oculto'}
                </span>
              </span>
              {(vm.contact.city || vm.contact.country) && (
                <span className="truncate">
                  {[vm.contact.city, vm.contact.country]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              )}
              {vm.owner.name != null && (
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    aria-hidden
                    className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-[10px] font-semibold text-(--color-ink-soft)"
                  >
                    {vm.owner.initials}
                  </span>
                  <span className="truncate">{vm.owner.name}</span>
                </span>
              )}
            </div>
          )}

          {/* 3 · Historia */}
          <div className="min-w-0 border-t border-dashed border-(--color-line) pt-[13px]">
            <p className="font-mono text-[10px] tracking-[0.12em] text-(--color-ink-faint) uppercase">
              {lastFollowUp
                ? `Último seguimiento · ${lastFollowUp.relativeLabel}`
                : 'Sin seguimientos registrados'}
            </p>
            {lastFollowUp && (
              <p className="truncate text-sm">
                {lastFollowUp.summary ||
                  (lastFollowUp.type
                    ? followUpTypeLabel[lastFollowUp.type]
                    : 'Seguimiento')}
              </p>
            )}
          </div>

          {/* 4 · Acciones secundarias */}
          {!compact && (
            <div
              className="flex flex-wrap items-center gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              {vm.stage && vm.permissions.canWrite && (
                <LeadStageButton
                  leadId={vm.identity.id}
                  initialType={vm.stage.key}
                  onChanged={onTypeChanged}
                />
              )}
              {/* gap-3: 12px es lo mínimo para que dos áreas táctiles de 44px
                  sobre botones de 32px queden pegadas sin superponerse. */}
              <div className="flex items-center gap-3">
                <LeadStrikethroughButton
                  leadId={vm.identity.id}
                  initialStruck={vm.flags.struck}
                  onToggled={onStrikeToggled}
                  className={`${ICON_BUTTON_CLASS} hover:border-(--color-rust) hover:bg-(--color-rust-soft)`}
                />
                <LeadFavoriteButton
                  leadId={vm.identity.id}
                  initialFavorite={vm.flags.starred}
                  className={`${ICON_BUTTON_CLASS} hover:border-(--color-amber) hover:bg-(--color-amber)/10`}
                />
              </div>
            </div>
          )}
        </div>

        {/* ── Derecha: el carril de decisión ───────────────────────────────
            Un div común a propósito: no es landmark, es parte de la card.
            La separación va por sombra `inset` y no por borde, así el apilado
            no corta el radio de la card. */}
        <div
          className={`flex flex-col justify-between gap-4 p-5 shadow-[inset_0_1px_0_var(--color-line)] ${RAIL_SIDE_CLASS} ${RAIL_TONE[staleness.temperature]}`}
        >
          <div>
            <p className="text-[28px] leading-none font-semibold">
              {days == null ? 'Nunca contactado' : days}
            </p>
            <p className="mt-1 text-xs">
              {days == null
                ? 'sin seguimientos'
                : `${pluralize(days, 'día', 'días')} sin contacto`}
            </p>
          </div>

          {(openOpps != null || lastQuoteAmountUsd != null) && (
            <div>
              {openOpps != null && (
                <p className="font-mono text-[10px] tracking-[0.12em] uppercase">
                  {openOpps === 0
                    ? 'sin oportunidades'
                    : `${openOpps} ${pluralize(openOpps, 'oportunidad', 'oportunidades')}`}
                </p>
              )}
              {lastQuoteAmountUsd != null && (
                <p className="font-mono text-[10px] tracking-[0.12em] uppercase">
                  {fmtUsd(lastQuoteAmountUsd)}
                </p>
              )}
            </div>
          )}

          {/* El trigger de `AddFollowUp` es un `.btn` de ~38px; `min-h-11` lo
              lleva al mínimo táctil de 44px sin tocar el componente. */}
          {vm.permissions.canWrite && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="[&>button]:min-h-11"
            >
              <AddFollowUp
                block
                refresh={false}
                {...(staleness.temperature === 'none'
                  ? { label: 'Primer contacto' }
                  : {})}
                action={async (fd) => {
                  const res = await addFollowUp(vm.identity.id, fd)
                  if (!res.error && res.followUp) {
                    onFollowUpAdded({
                      last_follow_up_at: res.followUp.happened_at,
                      last_follow_up_summary: res.followUp.summary,
                      last_follow_up_type: res.followUp.type,
                    })
                  }
                  return res
                }}
              />
            </div>
          )}
        </div>
      </Card>
    </div>
  )
}
