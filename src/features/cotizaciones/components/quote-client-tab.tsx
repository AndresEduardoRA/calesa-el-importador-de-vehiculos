'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { Check, ExternalLink, Loader2, Plus, UserRound, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { Modal } from '@/components/ui/modal'
import { LeadForm } from '@/features/leads/components/lead-form'
import { createLead } from '@/features/leads/actions'
import { LeadQuickDrawerBody } from '@/features/leads/components/lead-quick-drawer'
import { QuoteMasterDetail } from '@/features/cotizaciones/components/quote-master-detail'
import {
  fetchLeadFull,
  fetchLeadTags,
} from '@/features/cotizaciones/queries/quote-detail.client'
import type { SelectedLead } from '@/features/cotizaciones/types'
import type { LeadSafe, LeadTag } from '@/types/database'

const PAGE_SIZE = 8

/**
 * Tab de selección de cliente (compartido USA/China). Lista client-side sobre
 * los leads ya cargados por `getNewQuoteData`, con búsqueda + paginación. Tocar
 * un lead abre su detalle (drawer desktop / maestro-detalle mobile, reutilizando
 * LeadQuickDrawerBody); "Elegir" lo vincula a la cotización. Botón para crear
 * lead (reutiliza LeadForm).
 */
export function QuoteClientTab({
  leads,
  selectedLead,
  onSelect,
  currentUserId,
  currentUserRole,
}: {
  leads: Pick<LeadSafe, 'id' | 'full_name'>[]
  selectedLead: SelectedLead
  onSelect: (lead: SelectedLead) => void
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [createOpen, setCreateOpen] = useState(false)

  const [detailOpen, setDetailOpen] = useState(false)
  const [detailLead, setDetailLead] = useState<LeadSafe | null>(null)
  const [tags, setTags] = useState<LeadTag[]>([])

  useEffect(() => {
    let active = true
    fetchLeadTags().then((t) => {
      if (active) {
        setTags(t)
      }
    })
    return () => {
      active = false
    }
  }, [])

  const isAdmin = currentUserRole === 'admin' || currentUserRole === 'owner'

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) {
      return leads
    }
    return leads.filter((l) => (l.full_name ?? '').toLowerCase().includes(q))
  }, [leads, query])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageItems = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    (safePage - 1) * PAGE_SIZE + PAGE_SIZE,
  )

  async function openDetail(id: string) {
    setDetailOpen(true)
    setDetailLead(null)
    const full = await fetchLeadFull(id)
    setDetailLead(full)
  }
  function closeDetail() {
    setDetailOpen(false)
    setDetailLead(null)
  }

  const detail = detailOpen ? (
    detailLead ? (
      <LeadQuickDrawerBody
        lead={detailLead}
        tags={tags}
        creatorName={undefined}
        isAdmin={isAdmin}
        currentProfileId={currentUserId ?? ''}
        onClose={closeDetail}
      />
    ) : (
      <div className="flex justify-center py-10">
        <Loader2 size={18} className="animate-spin text-(--color-ink-faint)" />
      </div>
    )
  ) : null

  const detailFooter = detailLead ? (
    <Link
      href={`/leads/${detailLead.id}`}
      className="btn btn-copper w-full justify-center gap-2"
    >
      <ExternalLink size={14} /> Ver página completa
    </Link>
  ) : undefined

  const list = (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-3 py-1.5 text-sm font-medium transition-colors hover:bg-(--color-surface)"
          title="Crear lead"
        >
          <Plus size={14} /> Crear lead
        </button>
      </div>

      {selectedLead && (
        <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm dark:border-green-800 dark:bg-green-900/20">
          <UserRound
            size={14}
            className="shrink-0 text-green-700 dark:text-green-400"
          />
          <span className="min-w-0 flex-1 truncate font-medium text-green-800 dark:text-green-300">
            {selectedLead.name}
          </span>
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="shrink-0 rounded-full p-1 text-green-700 hover:bg-green-100 dark:text-green-400 dark:hover:bg-green-900/40"
            aria-label="Quitar cliente"
          >
            <X size={13} />
          </button>
        </div>
      )}

      <ListSearch
        value={query}
        onChange={(v) => {
          setQuery(v)
          setPage(1)
        }}
        placeholder="Buscar cliente…"
      />

      {pageItems.length === 0 ? (
        <p className="px-1 py-6 text-center text-sm text-(--color-ink-faint)">
          {query ? 'Sin coincidencias.' : 'No hay clientes.'}
        </p>
      ) : (
        <ul className="space-y-1">
          {pageItems.map((lead) => {
            const active = selectedLead?.id === lead.id
            return (
              <li key={lead.id} className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openDetail(lead.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-(--color-line) px-3 py-2 text-left text-sm transition-colors hover:border-(--color-copper)/60 hover:bg-(--color-surface-2)"
                >
                  <UserRound
                    size={14}
                    className="shrink-0 text-(--color-ink-faint)"
                  />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {lead.full_name ?? '—'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelect(
                      active
                        ? null
                        : { id: lead.id, name: lead.full_name ?? '' },
                    )
                  }
                  className={cn(
                    'btn btn-sm shrink-0 gap-1',
                    active ? 'btn-copper' : 'btn-secondary',
                  )}
                  title={active ? 'Quitar cliente' : 'Seleccionar cliente'}
                >
                  {active ? <Check size={14} /> : 'Elegir'}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <SimplePagination
        page={safePage}
        totalPages={totalPages}
        onChange={setPage}
      />
    </div>
  )

  return (
    <>
      <QuoteMasterDetail
        list={list}
        detail={detail}
        detailTitle={detailLead?.full_name ?? 'Cliente'}
        detailFooter={detailFooter}
        onBack={closeDetail}
      />

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nuevo lead"
        size="2xl"
      >
        <LeadForm
          action={createLead}
          mode="create"
          onSuccess={() => {
            toast.success('Lead creado')
            setCreateOpen(false)
            router.refresh()
          }}
        />
      </Modal>
    </>
  )
}
