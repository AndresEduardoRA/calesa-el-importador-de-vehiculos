'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { ExternalLink, Loader2, Plus, UserRound, X } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Modal } from '@/components/ui/modal'
import { LeadTypeBadge } from '@/components/ui/ui'
import { LeadForm } from '@/features/leads/components/lead-form'
import { createLead } from '@/features/leads/actions'
import { LeadQuickDrawerBody } from '@/features/leads/components/lead-quick-drawer'
import { QuoteMasterDetail } from '@/features/cotizaciones/components/quote-master-detail'
import { QuotePickerRow } from '@/features/cotizaciones/components/quote-picker-row'
import { QuotePickerListShell } from '@/features/cotizaciones/components/quote-picker-list-shell'
import {
  fetchLeadFull,
  fetchLeadTags,
} from '@/features/cotizaciones/queries/quote-detail.client'
import {
  fetchQuoteLeads,
  QUOTE_LEADS_PAGE_SIZE,
} from '@/features/cotizaciones/queries/quote-leads.client'
import type { SelectedLead } from '@/features/cotizaciones/types'
import type { LeadSafe, LeadTag, LeadType } from '@/types/database'

const TIPO_OPTIONS = [
  { value: '', label: 'Todos' },
  { value: 'lead', label: 'Lead' },
  { value: 'prospect', label: 'Prospecto' },
  { value: 'client', label: 'Cliente' },
] as const

/**
 * Tab de selección de cliente (compartido USA/China), en su propia card con
 * header/footer fijos — mismo patrón que `VehiclePickerList`: el filtro por
 * clasificación vive en el header (fijo, siempre visible), las filas
 * scrollean en medio y la paginación queda fija en el footer, para que el
 * modal que la contiene nunca necesite scroll estructural.
 *
 * Búsqueda + filtro + paginación son server-side sobre `leads_safe`
 * (`fetchQuoteLeads`, mismo patrón que `fetchQuoteVehicles`: no trae la
 * tabla completa, pide la página que corresponde en cada cambio). Tocar un
 * lead abre su detalle (drawer desktop / maestro-detalle mobile, reutilizando
 * LeadQuickDrawerBody); la fila lo vincula a la cotización. Botón "+" para
 * crear lead (reutiliza LeadForm).
 */
export function QuoteClientTab({
  selectedLead,
  onSelect,
  currentUserId,
  currentUserRole,
}: {
  selectedLead: SelectedLead
  onSelect: (lead: SelectedLead) => void
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [tipo, setTipo] = useState<LeadType | ''>('')
  const [page, setPage] = useState(1)
  const [createOpen, setCreateOpen] = useState(false)
  const [refreshToken, setRefreshToken] = useState(0)

  const [detailOpen, setDetailOpen] = useState(false)
  const [detailLead, setDetailLead] = useState<LeadSafe | null>(null)
  const [tags, setTags] = useState<LeadTag[]>([])

  const [rows, setRows] = useState<
    Pick<LeadSafe, 'id' | 'full_name' | 'type'>[]
  >([])
  const [total, setTotal] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)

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

  useEffect(() => {
    let active = true
    fetchQuoteLeads({ q: query, tipo: tipo || undefined, page })
      .then((res) => {
        if (!active) {
          return
        }
        setRows(res.rows)
        setTotal(res.total)
        setError(false)
        setLoaded(true)
      })
      .catch(() => {
        if (active) {
          setError(true)
          setLoaded(true)
        }
      })
    return () => {
      active = false
    }
  }, [query, tipo, page, refreshToken])

  const isAdmin = currentUserRole === 'admin' || currentUserRole === 'owner'

  const totalPages = Math.max(1, Math.ceil(total / QUOTE_LEADS_PAGE_SIZE))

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
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex shrink-0 gap-2">
        <div className="flex-1">
          <ListSearch
            value={query}
            onChange={(v) => {
              setQuery(v)
              setPage(1)
            }}
            placeholder="Buscar cliente"
          />
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-(--color-line) bg-(--color-surface) text-(--color-ink-soft) transition-colors hover:border-(--color-copper) hover:text-(--color-copper)"
          title="Crear lead"
          aria-label="Crear lead"
        >
          <Plus size={16} />
        </button>
      </div>

      {selectedLead && (
        <div className="flex shrink-0 items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm dark:border-green-800 dark:bg-green-900/20">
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

      <QuotePickerListShell
        header={
          <SegmentedControl
            size="sm"
            ariaLabel="Filtrar por clasificación"
            options={TIPO_OPTIONS}
            value={tipo}
            onChange={(v) => {
              setTipo(v as LeadType | '')
              setPage(1)
            }}
          />
        }
        footer={
          <SimplePagination
            page={page}
            totalPages={totalPages}
            onChange={setPage}
          />
        }
      >
        {!loaded ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-(--color-ink-soft)">
            <Loader2 size={15} className="animate-spin" /> Cargando…
          </div>
        ) : error ? (
          <p className="py-10 text-center text-sm text-(--color-rust)">
            No se pudo cargar la lista.
          </p>
        ) : rows.length === 0 ? (
          <p className="px-1 py-6 text-center text-sm text-(--color-ink-faint)">
            {query || tipo ? 'Sin coincidencias.' : 'No hay clientes.'}
          </p>
        ) : (
          <div className="space-y-2">
            {rows.map((lead) => {
              const active = selectedLead?.id === lead.id
              return (
                <QuotePickerRow
                  key={lead.id}
                  selected={active}
                  heightClassName="h-16"
                  selectedLabel="Elegido"
                  onSelect={() =>
                    onSelect(
                      active
                        ? null
                        : { id: lead.id, name: lead.full_name ?? '' },
                    )
                  }
                  onOpenDetail={() => openDetail(lead.id)}
                  leading={
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-(--color-ink-faint)">
                      <UserRound size={16} />
                    </div>
                  }
                  title={
                    <>
                      <h4 className="truncate text-sm font-medium">
                        {lead.full_name ?? '—'}
                      </h4>
                      <LeadTypeBadge type={lead.type} />
                    </>
                  }
                />
              )
            })}
          </div>
        )}
      </QuotePickerListShell>
    </div>
  )

  return (
    <>
      <QuoteMasterDetail
        list={list}
        detail={detail}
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
            setRefreshToken((t) => t + 1)
            router.refresh()
          }}
        />
      </Modal>
    </>
  )
}
