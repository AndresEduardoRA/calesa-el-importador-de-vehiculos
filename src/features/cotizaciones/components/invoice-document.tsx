'use client'

import { fmtBob, fmtUsd } from '@/lib/utils'
import type { CompanyInfo } from '@/features/cotizaciones/queries/company-info.client'
import type { QuoteInvoiceRow } from '@/features/cotizaciones/queries/quote-invoices.client'
import type { QuoteDetail } from '@/features/cotizaciones/types'

/**
 * La hoja del comprobante de venta, pensada para capturarse con `html-to-image`
 * y volcarse a un PDF A4.
 *
 * PENSADA PARA CAPTURA, no para pantalla: ancho fijo en px (no `%` ni `vw`),
 * colores literales y no variables del tema, y cero dependencia del modo
 * oscuro. `html-to-image` rasteriza lo que el navegador pinta, así que un
 * `var(--color-…)` que cambie con el tema saldría distinto según quién lo
 * descargue.
 *
 * NO es un documento fiscal. La leyenda del pie lo dice, y el
 * `COMMENT ON TABLE public.quote_invoices` explica por qué.
 */
export function InvoiceDocument({
  invoice,
  quote,
  company,
  logoBase64,
}: {
  invoice: QuoteInvoiceRow
  quote: QuoteDetail
  company: CompanyInfo
  logoBase64: string | null
}) {
  const anulado = invoice.voided_at != null
  const vehiculo =
    quote.title ?? quote.vehicle?.name ?? quote.office?.title ?? '—'

  return (
    <div
      style={{
        width: 794, // A4 a 96 dpi
        background: '#ffffff',
        color: '#111827',
        padding: 48,
        fontFamily: 'system-ui, -apple-system, sans-serif',
        position: 'relative',
      }}
    >
      {anulado && (
        <div
          style={{
            position: 'absolute',
            top: 300,
            left: 0,
            right: 0,
            textAlign: 'center',
            fontSize: 96,
            fontWeight: 800,
            color: 'rgba(240, 68, 56, 0.18)',
            transform: 'rotate(-18deg)',
            letterSpacing: 8,
            pointerEvents: 'none',
          }}
        >
          ANULADO
        </div>
      )}

      {/* Cabecera: emisor + número */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 24,
          borderBottom: '2px solid #111827',
          paddingBottom: 20,
        }}
      >
        <div style={{ minWidth: 0 }}>
          {logoBase64 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoBase64}
              alt=""
              style={{ height: 40, marginBottom: 10 }}
            />
          ) : null}
          <p style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>
            {company.legalName ?? 'El Importador de Vehículos'}
          </p>
          {company.taxId && (
            <p style={{ fontSize: 12, margin: '2px 0 0', color: '#4b5563' }}>
              NIT {company.taxId}
            </p>
          )}
          {company.address && (
            <p style={{ fontSize: 12, margin: '2px 0 0', color: '#4b5563' }}>
              {company.address}
            </p>
          )}
          {company.phone && (
            <p style={{ fontSize: 12, margin: '2px 0 0', color: '#4b5563' }}>
              {company.phone}
            </p>
          )}
        </div>

        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <p
            style={{
              fontSize: 11,
              letterSpacing: 2,
              textTransform: 'uppercase',
              color: '#6b7280',
              margin: 0,
            }}
          >
            Comprobante de venta
          </p>
          <p style={{ fontSize: 28, fontWeight: 800, margin: '4px 0 0' }}>
            {invoice.series}-{invoice.number}
          </p>
          <p style={{ fontSize: 12, margin: '4px 0 0', color: '#4b5563' }}>
            {invoice.issued_at}
          </p>
        </div>
      </div>

      {/* Receptor */}
      <div style={{ marginTop: 28 }}>
        <p
          style={{
            fontSize: 11,
            textTransform: 'uppercase',
            letterSpacing: 1,
            color: '#6b7280',
            margin: 0,
          }}
        >
          Cliente
        </p>
        <p style={{ fontSize: 15, fontWeight: 600, margin: '4px 0 0' }}>
          {invoice.customer_name}
        </p>
        {invoice.customer_tax_id && (
          <p style={{ fontSize: 12, margin: '2px 0 0', color: '#4b5563' }}>
            NIT {invoice.customer_tax_id}
          </p>
        )}
      </div>

      {/* Detalle */}
      <table
        style={{
          width: '100%',
          marginTop: 28,
          borderCollapse: 'collapse',
          fontSize: 13,
        }}
      >
        <thead>
          <tr style={{ background: '#f3f4f6' }}>
            <th
              style={{
                textAlign: 'left',
                padding: '10px 12px',
                fontWeight: 600,
              }}
            >
              Detalle
            </th>
            <th
              style={{
                textAlign: 'right',
                padding: '10px 12px',
                fontWeight: 600,
                width: 160,
              }}
            >
              Importe
            </th>
          </tr>
        </thead>
        <tbody>
          <tr style={{ borderBottom: '1px solid #e5e7eb' }}>
            <td style={{ padding: '14px 12px' }}>
              <span style={{ fontWeight: 600 }}>{vehiculo}</span>
              {quote.vehicle?.vin && (
                <span
                  style={{
                    display: 'block',
                    fontSize: 11,
                    color: '#6b7280',
                    marginTop: 2,
                  }}
                >
                  VIN {quote.vehicle.vin}
                </span>
              )}
            </td>
            <td
              style={{
                padding: '14px 12px',
                textAlign: 'right',
                whiteSpace: 'nowrap',
              }}
            >
              {fmtUsd(Number(invoice.amount_usd), false)}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Totales */}
      <div
        style={{ marginTop: 20, display: 'flex', justifyContent: 'flex-end' }}
      >
        <div style={{ minWidth: 280 }}>
          <Row
            label="Total USD"
            value={fmtUsd(Number(invoice.amount_usd), false)}
            strong
          />
          {invoice.amount_bob != null && (
            <Row
              label="Total Bs"
              value={fmtBob(Number(invoice.amount_bob), false)}
            />
          )}
          {invoice.exchange_rate != null && (
            <Row label="Tipo de cambio" value={String(invoice.exchange_rate)} />
          )}
        </div>
      </div>

      {invoice.notes && (
        <p
          style={{
            marginTop: 24,
            fontSize: 12,
            color: '#4b5563',
            whiteSpace: 'pre-wrap',
          }}
        >
          {invoice.notes}
        </p>
      )}

      {anulado && (
        <p
          style={{
            marginTop: 24,
            padding: '10px 12px',
            border: '1px solid #f04438',
            borderRadius: 6,
            fontSize: 12,
            color: '#b42318',
          }}
        >
          <strong>Comprobante anulado.</strong> {invoice.void_reason}
        </p>
      )}

      <p
        style={{
          marginTop: 40,
          paddingTop: 14,
          borderTop: '1px solid #e5e7eb',
          fontSize: 10,
          color: '#6b7280',
          lineHeight: 1.5,
        }}
      >
        Este documento es un comprobante interno de venta y{' '}
        <strong>no constituye factura fiscal</strong>. La factura tributaria se
        emite por separado a través del sistema de Impuestos Nacionales.
      </p>
    </div>
  )
}

function Row({
  label,
  value,
  strong = false,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 16,
        padding: '6px 0',
        borderTop: strong ? '2px solid #111827' : '1px solid #e5e7eb',
        fontSize: strong ? 15 : 13,
        fontWeight: strong ? 700 : 400,
      }}
    >
      <span>{label}</span>
      <span style={{ whiteSpace: 'nowrap' }}>{value}</span>
    </div>
  )
}
