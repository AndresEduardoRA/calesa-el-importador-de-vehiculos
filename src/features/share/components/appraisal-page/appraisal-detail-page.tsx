import type { CSSProperties } from 'react'
import { fmtUsd, fmtBob } from '@/lib/utils'
import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'
import {
  describeRateBasis,
  type AppraisalTramo,
} from '@/features/share/lib/quote-appraisal-amounts'
import {
  DOC_COLOR,
  FONT,
  PAGE_HEIGHT_PX,
  PAGE_MARGIN_PX,
  PAGE_WIDTH_PX,
  TRAMO_FILL,
} from './appraisal-page-constants'

const labelStyle: CSSProperties = {
  margin: 0,
  fontSize: 9,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  color: DOC_COLOR.inkSoft,
}

/** Reparto de tramos en 2 columnas: 4→2+2, 3→2+1. Solo se usa con 2+ tramos. */
function splitTramosForColumns(tramos: readonly AppraisalTramo[]): {
  left: AppraisalTramo[]
  right: AppraisalTramo[]
} {
  const mid = Math.ceil(tramos.length / 2)
  return { left: [...tramos.slice(0, mid)], right: [...tramos.slice(mid)] }
}

function TramoBlock({ tramo, fill }: { tramo: AppraisalTramo; fill: string }) {
  return (
    <div data-text-role="label" style={{ marginBottom: 12 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          marginBottom: 4,
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: 2,
            background: fill,
            flexShrink: 0,
          }}
        />
        <span
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            textTransform: 'uppercase',
          }}
        >
          {tramo.label}
        </span>
      </div>
      <p
        style={{
          margin: '0 0 4px 14px',
          fontSize: 9,
          color: DOC_COLOR.inkSoft,
        }}
      >
        {tramo.note}
      </p>
      <div style={{ marginLeft: 14 }}>
        {tramo.items.map((item) => (
          <div
            key={item.label}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 8,
              padding: '2px 0',
              fontSize: 9.5,
              color: item.informational ? DOC_COLOR.inkSoft : DOC_COLOR.ink,
            }}
          >
            <span>
              {item.label}
              {item.hint ? ` (${item.hint})` : ''}
            </span>
            <span style={{ fontWeight: item.informational ? 400 : 600 }}>
              {fmtUsd(item.amountUsd)}
            </span>
          </div>
        ))}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: 8,
            padding: '3px 0 0',
            marginTop: 2,
            borderTop: `1px solid ${DOC_COLOR.line}`,
            fontSize: 9.5,
            fontWeight: 700,
          }}
        >
          <span>Subtotal</span>
          <span>{fmtUsd(tramo.amountUsd)}</span>
        </div>
      </div>
    </div>
  )
}

/**
 * Página 2 del informe: el desglose. Solo se renderiza cuando hay más de un
 * tramo (Oficina, con un único tramo, no tiene página 2 — su desglose ya se
 * ve completo en la página 1).
 */
export function AppraisalDetailPage({ data: d }: { data: QuoteAppraisalData }) {
  const { amounts } = d
  const { left, right } = splitTramosForColumns(amounts.tramos)
  const fillOf = (tramo: AppraisalTramo): string =>
    TRAMO_FILL[amounts.tramos.indexOf(tramo) % TRAMO_FILL.length] ??
    DOC_COLOR.ink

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
          paddingBottom: 10,
          borderBottom: `1px solid ${DOC_COLOR.line}`,
        }}
      >
        <div>
          <p data-text-role="label" style={{ ...labelStyle, fontSize: 10 }}>
            Desglose
          </p>
          <p style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 700 }}>
            {d.title} · #{d.quoteId.slice(0, 8)}
          </p>
        </div>
        <span
          data-text-role="label"
          style={{ fontSize: 9, color: DOC_COLOR.inkSoft }}
        >
          2 / 2
        </span>
      </div>

      {/* ── Tramos, 2 columnas ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 20,
          marginTop: 12,
        }}
      >
        <div>
          {left.map((t) => (
            <TramoBlock key={t.key} tramo={t} fill={fillOf(t)} />
          ))}
        </div>
        <div>
          {right.map((t) => (
            <TramoBlock key={t.key} tramo={t} fill={fillOf(t)} />
          ))}
        </div>
      </div>

      {/* ── Base imponible (CIF) — solo USA, y explícitamente NO es un tramo ── */}
      {amounts.taxBase && (
        <div
          data-text-role="label"
          style={{
            marginTop: 4,
            padding: '10px 12px',
            borderRadius: 6,
            background: '#fafbfc',
            border: `1px solid ${DOC_COLOR.line}`,
          }}
        >
          <p style={{ margin: 0, fontSize: 10.5, fontWeight: 700 }}>
            {amounts.taxBase.label}
          </p>
          <p
            style={{
              margin: '2px 0 6px',
              fontSize: 9,
              color: DOC_COLOR.inkSoft,
            }}
          >
            {amounts.taxBase.note}
          </p>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0 20px',
            }}
          >
            {amounts.taxBase.parts.map((part) => (
              <div
                key={part.label}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '1px 0',
                  fontSize: 9.5,
                }}
              >
                <span>
                  {part.label}
                  {part.hint ? ` (${part.hint})` : ''}
                </span>
                <span style={{ fontWeight: 600 }}>
                  {fmtUsd(part.amountUsd)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Caja de totales ── */}
      <div
        style={{
          marginTop: 12,
          padding: '10px 12px',
          borderRadius: 8,
          border: `1px solid ${DOC_COLOR.lineStrong}`,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          <span>Total en dólares</span>
          <span>{fmtUsd(amounts.totalUsd)}</span>
        </div>
        <div
          data-text-role="label"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 9.5,
            color: DOC_COLOR.inkSoft,
            marginTop: 3,
          }}
        >
          <span>En bolivianos, cambio mixto</span>
          <span>{fmtBob(amounts.totalBob)}</span>
        </div>
        {amounts.aside && (
          <div
            data-text-role="label"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 9.5,
              color: DOC_COLOR.inkSoft,
              marginTop: 3,
            }}
          >
            <span>{amounts.aside.label} (no suma)</span>
            <span>{fmtUsd(amounts.aside.asideUsd)}</span>
          </div>
        )}
      </div>

      {/* ── Footer ── */}
      <div
        data-text-role="label"
        style={{
          marginTop: 'auto',
          paddingTop: 10,
          borderTop: `1px solid ${DOC_COLOR.line}`,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 14,
        }}
      >
        <p
          style={{
            margin: 0,
            maxWidth: 480,
            fontSize: 9,
            color: DOC_COLOR.inkSoft,
          }}
        >
          {describeRateBasis(amounts.tramos)}
        </p>
        {d.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={d.logoUrl}
            alt=""
            style={{ height: 20, objectFit: 'contain' }}
          />
        )}
      </div>
    </div>
  )
}
