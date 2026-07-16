import { notFound } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { getLiveMode } from '@/lib/layout/live'
import { PageHeader, BackLink, Card, Stat } from '@/components/ui/ui'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import {
  buildAppraisalData,
  buildChinaAppraisalData,
} from '@/features/cotizaciones/lib/quote-appraisal'
import {
  getQuoteAttachments,
  getQuoteDetail,
  getQuoteDisplaySettings,
  getReporterName,
} from '@/features/cotizaciones/queries/quote-detail'
import { QuoteAppraisalButton } from '@/features/share/components/quote-appraisal-modal'
import { StatusSemaphore } from '@/features/cotizaciones/list/components/status-semaphore'
import { QuoteModerationActions } from '@/features/cotizaciones/list/components/quote-accordion/quote-moderation-actions'
import { QuoteAttachmentsSection } from '@/features/cotizaciones/components/quote-attachments-section'

export const dynamic = 'force-dynamic'

export default async function CotizacionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  await requireProfile()
  const { role } = await getPerspective()
  const canManage = role === 'admin' || role === 'owner'
  const live = await getLiveMode()

  const quote = await getQuoteDetail(id)
  if (!quote) {
    notFound()
  }

  const reportedByName = quote.reported_by
    ? await getReporterName(quote.reported_by)
    : null

  const settingsRow = await getQuoteDisplaySettings()
  const exchangeMode = (quote.exchange_mode ??
    settingsRow.quote_exchange_mode ??
    'both') as 'official' | 'blue' | 'both'
  const showBob = quote.show_bob ?? settingsRow.quote_show_bob ?? true

  const attachments = await getQuoteAttachments(id)

  const isChina = quote.import_source === 'china'
  const appraisal = isChina
    ? buildChinaAppraisalData(quote, { exchangeMode, showBob, attachments })
    : buildAppraisalData(quote, { exchangeMode, showBob, attachments })

  const showBlue = exchangeMode === 'blue' || exchangeMode === 'both' || isChina
  const showOfficial =
    !isChina && (exchangeMode === 'official' || exchangeMode === 'both')

  return (
    <div className="space-y-6">
      <BackLink href="/cotizaciones" label="Volver a cotizaciones" />

      <PageHeader
        kicker="Cotización"
        title={appraisal.title}
        subtitle={`${appraisal.kindLabel} · ${appraisal.statusLabel} · creada ${relativeTime(quote.created_at)}`}
        action={
          <div className="flex items-center gap-3">
            <StatusSemaphore
              status={quote.status}
              reportsCount={quote.reports_count}
            />
            <QuoteAppraisalButton data={appraisal} />
          </div>
        }
      />

      {/* ── Identificación ── */}
      <Card className="p-5">
        <h3 className="mb-3 font-semibold">Identificación</h3>
        <div className="flex flex-wrap gap-4">
          {appraisal.vehicle?.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={appraisal.vehicle.imageUrl}
              alt=""
              className="h-28 w-40 shrink-0 rounded object-cover"
            />
          )}
          <div className="min-w-0 flex-1 space-y-1 text-sm">
            {appraisal.vehicle ? (
              <>
                <p className="font-semibold">
                  {appraisal.vehicle.name}
                  {appraisal.vehicle.year ? ` (${appraisal.vehicle.year})` : ''}
                </p>
                <p className="text-(--color-ink-soft)">
                  Lote {appraisal.vehicle.lot || '—'} · VIN{' '}
                  {appraisal.vehicle.vin ?? '—'}
                </p>
                <p className="text-(--color-ink-soft)">
                  {[
                    appraisal.vehicle.color,
                    appraisal.vehicle.transmission,
                    appraisal.vehicle.fuelType,
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </p>
              </>
            ) : (
              <p className="text-(--color-ink-faint) italic">
                Sin vehículo vinculado.
              </p>
            )}
            <p className="text-(--color-ink-soft)">
              Cliente: {appraisal.leadName ?? 'Sin cliente asignado'}
            </p>
          </div>
        </div>
      </Card>

      {/* ── Tipos de cambio ── */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat
          label="Dólar oficial"
          value={appraisal.officialDollar.toFixed(2)}
          accent={showOfficial}
        />
        <Stat
          label="Dólar paralelo"
          value={appraisal.blueDollar.toFixed(2)}
          accent={showBlue}
        />
      </div>

      {/* ── Secciones de desglose (costos / impuestos / pólizas) ── */}
      {appraisal.sections.map((s) => (
        <Card key={s.title} className="p-5">
          <h3 className="mb-3 font-semibold">{s.title}</h3>
          <div className="divide-y divide-(--color-line) text-sm">
            {s.items.map((it) => (
              <div
                key={it.label}
                className="flex items-center justify-between py-1.5"
              >
                <span>
                  {it.label}
                  {it.hint && (
                    <span className="ml-1.5 text-xs text-(--color-ink-faint)">
                      ({it.hint})
                    </span>
                  )}
                </span>
                <span className="font-medium tabular-nums">
                  {fmtUsd(it.value, live)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      ))}

      {/* ── Totales destacados ── */}
      <div
        className={`grid gap-3 sm:grid-cols-${
          appraisal.showParticipationGuarantee ? '3' : '2'
        }`}
      >
        {showBlue && (
          <Stat
            label="Total (paralelo)"
            value={fmtUsd(appraisal.totalUsdBlue, live)}
            accent
          />
        )}
        {showOfficial && (
          <Stat
            label="Total (oficial)"
            value={fmtUsd(
              appraisal.totalUsdOfficial ?? appraisal.totalUsdBlue,
              live,
            )}
            accent
          />
        )}
        {appraisal.showBob && (
          <Stat
            label="Total en bolivianos"
            value={fmtBob(appraisal.totalBob, live)}
          />
        )}
      </div>
      {appraisal.showParticipationGuarantee &&
        appraisal.participationGuarantee > 0 && (
          <Stat
            label="Garantía de participación"
            value={fmtUsd(appraisal.participationGuarantee, live)}
          />
        )}

      {/* ── Moderación ── */}
      {(appraisal.reportsCount > 0 ||
        quote.status === 'invalid' ||
        canManage) && (
        <Card className="p-5">
          <h3 className="mb-2 font-semibold">Moderación</h3>
          {appraisal.reportsCount > 0 && (
            <>
              <p className="text-sm text-(--color-ink-soft)">
                {appraisal.reportsCount} reporte(s)
                {appraisal.reportedAtLabel
                  ? ` · último: ${appraisal.reportedAtLabel}`
                  : ''}
                {reportedByName ? ` · por: ${reportedByName}` : ''}
              </p>
              {appraisal.reportReason && (
                <p className="mt-1 text-sm">{appraisal.reportReason}</p>
              )}
            </>
          )}
          {appraisal.reportsCount === 0 && quote.status === 'invalid' && (
            <p className="text-sm text-(--color-ink-soft)">
              Cotización marcada como inválida.
            </p>
          )}
          <QuoteModerationActions
            quoteId={quote.id}
            status={quote.status}
            canManage={canManage}
          />
        </Card>
      )}

      {/* ── Adjuntos ── */}
      <QuoteAttachmentsSection
        quoteId={quote.id}
        attachments={appraisal.attachments}
        canManage={canManage}
      />
    </div>
  )
}
