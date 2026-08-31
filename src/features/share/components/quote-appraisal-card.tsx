import type { CSSProperties } from 'react'
import { fmtUsd, fmtBob } from '@/lib/utils'
import {
  DISCLAIMER,
  type QuoteAppraisalData,
} from '@/features/share/lib/quote-appraisal'

// ─────────────────────────────────────────────────────────────────────────
// Paleta e inline styles — igual criterio que quote-export-card.tsx: estilos
// inline (no clases con variables CSS) para que html-to-image capture bien.
// ─────────────────────────────────────────────────────────────────────────
const INK = '#1a1a1a'
const TEAL = '#31869b'
const PALE_BLUE = '#daeef3'
const GREEN = '#e8f5e0'
const MAROON = '#963634'
const LINE = '#d9d9d9'
const FONT = 'Arial, Helvetica, sans-serif'
const WIDTH = 800

const section: CSSProperties = {
  border: `1px solid ${LINE}`,
  borderRadius: 6,
  overflow: 'hidden',
  marginTop: 16,
}

const sectionTitle: CSSProperties = {
  background: TEAL,
  color: '#fff',
  fontWeight: 700,
  fontSize: 13,
  padding: '6px 12px',
  textTransform: 'uppercase',
  letterSpacing: '0.03em',
}

const row: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 12,
  padding: '5px 12px',
  borderTop: `1px solid ${LINE}`,
  fontSize: 13,
}

function fmtRateNum(n: number) {
  return n.toLocaleString('es-BO', { maximumFractionDigits: 2 })
}

export function QuoteAppraisalCard({ data: d }: { data: QuoteAppraisalData }) {
  // `totalUsdOfficial == null` = este origen no tiene un total al cambio
  // oficial (China, Oficina), así que solo se muestra el paralelo.
  const hasOfficialTotal = d.totalUsdOfficial != null
  const showBlue =
    d.exchangeMode === 'blue' || d.exchangeMode === 'both' || !hasOfficialTotal
  const showOfficial =
    hasOfficialTotal &&
    (d.exchangeMode === 'official' || d.exchangeMode === 'both')

  // Segundo boliviano (solo Oficina, ver `totalBobOfficial`): mismo criterio
  // que arriba, pero independiente de `hasOfficialTotal` porque Oficina no
  // tiene un total oficial en USD distinto y sin embargo sí tiene un Bs
  // distinto según el TC elegido.
  const hasOfficialBob = d.totalBobOfficial != null
  const showBlueBob =
    !hasOfficialBob || d.exchangeMode === 'blue' || d.exchangeMode === 'both'
  const showOfficialBob =
    hasOfficialBob &&
    (d.exchangeMode === 'official' || d.exchangeMode === 'both')

  return (
    <div
      style={{
        width: WIDTH,
        background: '#fff',
        color: INK,
        fontFamily: FONT,
        border: `1px solid ${LINE}`,
        borderRadius: 8,
        padding: 20,
      }}
    >
      {/* ── Header ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: TEAL,
          color: '#fff',
          borderRadius: 6,
          padding: '14px 18px',
        }}
      >
        <div>
          <p
            style={{
              margin: 0,
              fontSize: 11,
              letterSpacing: '0.08em',
              opacity: 0.85,
            }}
          >
            INFORME DE AVALÚO
          </p>
          <p style={{ margin: '2px 0 0', fontSize: 20, fontWeight: 800 }}>
            {d.title}
          </p>
        </div>
        {d.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={d.logoUrl}
            alt=""
            style={{ height: 36, objectFit: 'contain' }}
          />
        )}
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 8,
          marginTop: 10,
          fontSize: 12,
          color: '#555',
        }}
      >
        <span>Cotización #{d.quoteId.slice(0, 8)}</span>
        <span>Asesor: {d.asesor}</span>
        <span>{d.statusLabel}</span>
        <span>Generado el {d.generatedAtLabel}</span>
      </div>

      {/* ── Identificación ── */}
      <div style={section}>
        <p style={sectionTitle}>Identificación</p>
        <div style={{ display: 'flex', gap: 14, padding: 12 }}>
          {d.vehicle?.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={d.vehicle.imageUrl}
              alt=""
              style={{
                width: 140,
                height: 100,
                objectFit: 'cover',
                borderRadius: 6,
                flexShrink: 0,
              }}
            />
          )}
          <div style={{ fontSize: 13, lineHeight: 1.6 }}>
            <p style={{ margin: 0, fontWeight: 700, fontSize: 15 }}>
              {d.vehicle
                ? `${d.vehicle.name}${d.vehicle.year ? ` (${d.vehicle.year})` : ''}`
                : 'Sin vehículo vinculado'}
            </p>
            {d.vehicle && (
              <>
                <p style={{ margin: 0 }}>
                  Lote: {d.vehicle.lot || '—'} · VIN: {d.vehicle.vin ?? '—'}
                </p>
                <p style={{ margin: 0 }}>
                  {[
                    d.vehicle.color,
                    d.vehicle.transmission,
                    d.vehicle.mileage != null
                      ? `${d.vehicle.mileage} mi`
                      : null,
                    d.vehicle.fuelType,
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </p>
                <p style={{ margin: 0 }}>
                  {[
                    d.vehicle.engineType,
                    d.vehicle.cylinders,
                    d.vehicle.drivetrain,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p style={{ margin: 0 }}>
                  {[d.vehicle.primaryDamage, d.vehicle.secondaryDamage]
                    .filter(Boolean)
                    .join(' / ') || 'Sin daños registrados'}
                </p>
              </>
            )}
            <p style={{ margin: '6px 0 0' }}>
              Cliente: {d.leadName ?? 'Sin cliente asignado'} · {d.kindLabel}
              {d.vehicleTypeLabel ? ` · ${d.vehicleTypeLabel}` : ''}
            </p>
          </div>
        </div>
      </div>

      {/* ── Tipos de cambio ── */}
      <div style={section}>
        <p style={sectionTitle}>Tipos de cambio</p>
        <div style={{ display: 'flex', padding: 12, gap: 24, fontSize: 13 }}>
          <span
            style={{ fontWeight: d.exchangeMode === 'official' ? 700 : 400 }}
          >
            Oficial: {fmtRateNum(d.officialDollar)} Bs
          </span>
          <span style={{ fontWeight: d.exchangeMode === 'blue' ? 700 : 400 }}>
            Paralelo: {fmtRateNum(d.blueDollar)} Bs
          </span>
        </div>
      </div>

      {/* ── Secciones de desglose ── */}
      {d.sections.map((s) => (
        <div key={s.title} style={section}>
          <p style={sectionTitle}>{s.title}</p>
          {s.items.map((it) => (
            <div key={it.label} style={row}>
              <span>
                {it.label}
                {it.hint && (
                  <span style={{ color: '#888', marginLeft: 6 }}>
                    ({it.hint})
                  </span>
                )}
              </span>
              <span style={{ fontWeight: 600 }}>{fmtUsd(it.value)}</span>
            </div>
          ))}
        </div>
      ))}

      {/* ── Totales destacados ── */}
      <div style={{ ...section, borderColor: TEAL }}>
        <p style={sectionTitle}>Totales</p>
        <div
          style={{
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {showBlue && (
            <div
              style={{
                ...row,
                borderTop: 'none',
                background: PALE_BLUE,
                borderRadius: 4,
              }}
            >
              <span style={{ fontWeight: 700 }}>Total (dólar paralelo)</span>
              <span style={{ fontWeight: 800 }}>{fmtUsd(d.totalUsdBlue)}</span>
            </div>
          )}
          {showOfficial && (
            <div
              style={{
                ...row,
                borderTop: 'none',
                background: PALE_BLUE,
                borderRadius: 4,
              }}
            >
              <span style={{ fontWeight: 700 }}>Total (dólar oficial)</span>
              <span style={{ fontWeight: 800 }}>
                {fmtUsd(d.totalUsdOfficial ?? d.totalUsdBlue)}
              </span>
            </div>
          )}
          {d.showBob && showBlueBob && (
            <div
              style={{
                ...row,
                borderTop: 'none',
                background: MAROON,
                color: '#fff',
                borderRadius: 4,
              }}
            >
              <span style={{ fontWeight: 700 }}>
                {hasOfficialBob ? 'Total Bs (paralelo)' : 'Total en bolivianos'}
              </span>
              <span style={{ fontWeight: 800 }}>{fmtBob(d.totalBob)}</span>
            </div>
          )}
          {d.showBob && showOfficialBob && (
            <div
              style={{
                ...row,
                borderTop: 'none',
                background: MAROON,
                color: '#fff',
                borderRadius: 4,
              }}
            >
              <span style={{ fontWeight: 700 }}>Total Bs (oficial)</span>
              <span style={{ fontWeight: 800 }}>
                {fmtBob(d.totalBobOfficial ?? d.totalBob)}
              </span>
            </div>
          )}
          {d.showParticipationGuarantee && d.participationGuarantee > 0 && (
            <div
              style={{
                ...row,
                borderTop: 'none',
                background: GREEN,
                borderRadius: 4,
              }}
            >
              <span>Garantía de participación</span>
              <span style={{ fontWeight: 600 }}>
                {fmtUsd(d.participationGuarantee)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ── Moderación (solo si hay reportes) ── */}
      {d.reportsCount > 0 && (
        <div style={{ ...section, borderColor: '#e0b0b0' }}>
          <p style={sectionTitle}>Moderación</p>
          <div style={{ padding: 12, fontSize: 12, color: '#555' }}>
            <p style={{ margin: 0 }}>
              {d.reportsCount} reporte(s)
              {d.reportedAtLabel ? ` · último: ${d.reportedAtLabel}` : ''}
            </p>
            {d.reportReason && (
              <p style={{ margin: '4px 0 0' }}>Motivo: {d.reportReason}</p>
            )}
          </div>
        </div>
      )}

      {/* ── Adjuntos ── */}
      <div style={section}>
        <p style={sectionTitle}>Adjuntos</p>
        <div style={{ padding: 12, fontSize: 13 }}>
          {d.attachments.length === 0 ? (
            <p style={{ margin: 0, color: '#888' }}>Sin adjuntos.</p>
          ) : (
            d.attachments.map((a) => (
              <p key={a.id} style={{ margin: '2px 0' }}>
                {a.filename} <span style={{ color: '#888' }}>({a.kind})</span>
              </p>
            ))
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <div
        style={{
          marginTop: 16,
          borderTop: `1px solid ${LINE}`,
          paddingTop: 10,
          fontSize: 11,
          color: '#888',
        }}
      >
        <p style={{ margin: 0 }}>
          Generado el {d.generatedAtLabel} · Cotización creada el{' '}
          {d.createdAtLabel}
        </p>
        <p style={{ margin: '4px 0 0' }}>{DISCLAIMER}</p>
      </div>
    </div>
  )
}
