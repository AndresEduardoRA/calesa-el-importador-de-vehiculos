import type { CSSProperties } from 'react'
import { fmtUsd, fmtBob } from '@/lib/utils'
import {
  DISCLAIMER,
  type QuoteAppraisalData,
} from '@/features/share/lib/quote-appraisal'
import {
  DOC_COLOR,
  FONT,
  FONT_MONO,
  MIN_SEGMENT_WIDTH_PX,
  PAGE_HEIGHT_PX,
  PAGE_MARGIN_PX,
  PAGE_WIDTH_PX,
  TRAMO_FILL,
} from './appraisal-page-constants'

function fmtRateNum(n: number) {
  return n.toLocaleString('es-BO', { maximumFractionDigits: 2 })
}

const labelStyle: CSSProperties = {
  margin: 0,
  fontSize: 9,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  color: DOC_COLOR.inkSoft,
}

const valueStyle: CSSProperties = {
  margin: '1px 0 0',
  fontSize: 12,
  fontWeight: 700,
  color: DOC_COLOR.ink,
}

/**
 * Página 1 del informe: el resumen. Un solo número manda (`amounts.totalUsd`
 * / `totalBob`, no `data.totalUsdBlue` — ver DECISIONES.md), la garantía va
 * aparte, y "cómo se compone" (barra + tabla) sale entera de `amounts.tramos`
 * — nada en esta página inventa un número que no esté ahí.
 */
export function AppraisalSummaryPage({
  data: d,
}: {
  data: QuoteAppraisalData
}) {
  const { amounts } = d
  const v = d.vehicle

  return (
    <div
      style={{
        width: PAGE_WIDTH_PX,
        height: PAGE_HEIGHT_PX,
        padding: PAGE_MARGIN_PX,
        boxSizing: 'border-box',
        background: '#fff',
        color: DOC_COLOR.ink,
        fontFamily: FONT,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* ── Header ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
        }}
      >
        <div>
          <p data-text-role="label" style={{ ...labelStyle, fontSize: 10 }}>
            Informe de avalúo
          </p>
          <h1
            style={{
              margin: '2px 0 0',
              fontSize: 20,
              fontWeight: 800,
              color: DOC_COLOR.ink,
            }}
          >
            {d.title}
          </h1>
        </div>
        {d.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={d.logoUrl}
            alt=""
            style={{ height: 28, objectFit: 'contain' }}
          />
        )}
      </div>

      {/* ── Meta row ── */}
      <div
        data-text-role="label"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 16,
          marginTop: 10,
          paddingBottom: 10,
          borderBottom: `1px solid ${DOC_COLOR.line}`,
          fontSize: 9.5,
          color: DOC_COLOR.inkSoft,
        }}
      >
        <span>Cotización #{d.quoteId.slice(0, 8)}</span>
        <span>Asesor: {d.asesor}</span>
        <span>Cliente: {d.leadName ?? 'Sin cliente asignado'}</span>
        <span>Generado el {d.generatedAtLabel}</span>
      </div>

      {/* ── Foto + specs ── */}
      <div style={{ display: 'flex', gap: 14, marginTop: 12 }}>
        <div
          style={{
            width: 150,
            height: 104,
            borderRadius: 6,
            flexShrink: 0,
            overflow: 'hidden',
            background: DOC_COLOR.line,
          }}
        >
          {v?.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={v.imageUrl}
              alt=""
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : null}
        </div>
        <div
          style={{
            flex: 1,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
          }}
        >
          <div>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>
              {v
                ? `${v.name}${v.year ? ` (${v.year})` : ''}`
                : 'Sin vehículo vinculado'}
            </p>
            <p
              data-text-role="label"
              style={{
                margin: '2px 0 0',
                fontSize: 9.5,
                color: DOC_COLOR.inkSoft,
              }}
            >
              {d.kindLabel}
              {d.vehicleTypeLabel ? ` · ${d.vehicleTypeLabel}` : ''}
            </p>
          </div>
          {v && (
            <>
              <div>
                <p data-text-role="label" style={labelStyle}>
                  Lote / VIN
                </p>
                <p style={valueStyle}>
                  {v.lot || '—'} · {v.vin ?? '—'}
                </p>
              </div>
              <div>
                <p data-text-role="label" style={labelStyle}>
                  Motor / tracción
                </p>
                <p style={valueStyle}>
                  {[v.engineType, v.cylinders, v.drivetrain]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </p>
              </div>
              <div>
                <p data-text-role="label" style={labelStyle}>
                  Color / caja
                </p>
                <p style={valueStyle}>
                  {[v.color, v.transmission].filter(Boolean).join(' · ') || '—'}
                </p>
              </div>
              <div>
                <p data-text-role="label" style={labelStyle}>
                  Kilometraje
                </p>
                <p style={valueStyle}>
                  {v.mileage != null ? `${v.mileage} mi` : '—'}
                </p>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <p data-text-role="label" style={labelStyle}>
                  Daño declarado
                </p>
                <p style={valueStyle}>
                  {[v.primaryDamage, v.secondaryDamage]
                    .filter(Boolean)
                    .join(' / ') || 'Sin daños registrados'}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ── Total ── */}
      <div
        style={{
          marginTop: 14,
          padding: '12px 14px',
          borderRadius: 8,
          border: `1px solid ${DOC_COLOR.lineStrong}`,
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
        }}
      >
        <div>
          <p data-text-role="label" style={labelStyle}>
            Total
          </p>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 10,
              marginTop: 2,
            }}
          >
            <span
              style={{ fontFamily: FONT_MONO, fontSize: 30, fontWeight: 700 }}
            >
              {fmtUsd(amounts.totalUsd)}
            </span>
            <span style={{ fontSize: 13, color: DOC_COLOR.inkSoft }}>
              {fmtBob(amounts.totalBob)}
            </span>
          </div>
        </div>
        {amounts.aside && (
          <div
            style={{
              textAlign: 'right',
              padding: '8px 12px',
              borderRadius: 6,
              border: `1px solid ${DOC_COLOR.line}`,
              maxWidth: 220,
            }}
          >
            <p data-text-role="label" style={labelStyle}>
              {amounts.aside.label}
            </p>
            <p style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 700 }}>
              {fmtUsd(amounts.aside.asideUsd)}
            </p>
            <p
              data-text-role="label"
              style={{
                margin: '2px 0 0',
                fontSize: 9,
                color: DOC_COLOR.inkSoft,
              }}
            >
              {amounts.aside.caption}
            </p>
          </div>
        )}
      </div>

      {/* ── Cómo se compone ── */}
      <div style={{ marginTop: 14 }}>
        <p
          data-text-role="label"
          style={{ ...labelStyle, fontSize: 10, marginBottom: 6 }}
        >
          Cómo se compone
        </p>
        <div
          data-testid="appraisal-bar-track"
          style={{
            display: 'flex',
            height: 22,
            borderRadius: 5,
            overflow: 'hidden',
            border: `1px solid ${DOC_COLOR.line}`,
          }}
        >
          {amounts.tramos.map((t, i) => (
            <div
              key={t.key}
              data-testid="appraisal-bar-segment"
              style={{
                flex: `1 1 ${t.width}`,
                minWidth: MIN_SEGMENT_WIDTH_PX,
                background: TRAMO_FILL[i % TRAMO_FILL.length],
              }}
            />
          ))}
        </div>

        <div style={{ marginTop: 8 }}>
          {amounts.tramos.map((t, i) => (
            <div
              key={t.key}
              data-testid="appraisal-tramo-row"
              data-text-role="label"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '4px 0',
                borderTop: `1px solid ${DOC_COLOR.line}`,
                fontSize: 10.5,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: TRAMO_FILL[i % TRAMO_FILL.length],
                  flexShrink: 0,
                }}
              />
              <span style={{ flex: 1 }}>{t.label}</span>
              <span style={{ color: DOC_COLOR.inkSoft, fontSize: 9.5 }}>
                {t.note}
              </span>
              <span
                style={{ fontWeight: 700, minWidth: 80, textAlign: 'right' }}
              >
                {fmtUsd(t.amountUsd)}
              </span>
              <span
                style={{
                  color: DOC_COLOR.inkSoft,
                  minWidth: 34,
                  textAlign: 'right',
                }}
              >
                {t.percent}%
              </span>
            </div>
          ))}
          <div
            data-text-role="label"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 0',
              borderTop: `1px solid ${DOC_COLOR.lineStrong}`,
              fontSize: 10.5,
              fontWeight: 700,
            }}
          >
            <span style={{ width: 8, flexShrink: 0 }} />
            <span style={{ flex: 1 }}>Total</span>
            <span style={{ minWidth: 80, textAlign: 'right' }}>
              {fmtUsd(amounts.totalUsd)}
            </span>
            <span style={{ minWidth: 34, textAlign: 'right' }}>100%</span>
          </div>
        </div>
      </div>

      {/* ── Footer ── */}
      <div
        data-text-role="label"
        style={{
          marginTop: 'auto',
          paddingTop: 10,
          borderTop: `1px solid ${DOC_COLOR.line}`,
          display: 'flex',
          justifyContent: 'space-between',
          gap: 14,
          fontSize: 9,
          color: DOC_COLOR.inkSoft,
        }}
      >
        <p style={{ margin: 0, maxWidth: 420 }}>{DISCLAIMER}</p>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <p style={{ margin: 0 }}>
            Oficial: {fmtRateNum(amounts.rates.official)} Bs
          </p>
          <p style={{ margin: 0 }}>
            Paralelo: {fmtRateNum(amounts.rates.parallel)} Bs
          </p>
        </div>
      </div>
    </div>
  )
}
