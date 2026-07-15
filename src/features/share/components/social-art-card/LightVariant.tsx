import { BLUE, FONT, LIGHT_BG } from '../../constants'
import type { VProps } from '../../types'
import { LightContent } from './LightContent'

// ── Variante clara vertical (story / retrato / cuadrado) ──────────────────────
// La fecha de subasta ya NO vive en el header: ahora va como texto bajo el
// nombre del vehículo (ver LightContent → AuctionLine).

export function LightVariant(p: VProps) {
  const { W, H, SIDE } = p.dims
  const sc = p.dims.scale
  const n = (v: number) => Math.round(v * sc)
  const imgH = Math.round(H * (p.withThumbs ? 0.2917 : 0.3646))

  return (
    <div
      style={{
        width: W,
        height: H,
        background: LIGHT_BG,
        fontFamily: FONT,
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* Header: solo logo */}
      <div
        style={{
          padding: `${n(52)}px ${SIDE}px ${n(40)}px`,
          display: 'flex',
          alignItems: 'center',
        }}
      >
        {p.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={p.logoUrl}
            alt="Logo"
            style={{
              height: n(52),
              maxWidth: n(320),
              objectFit: 'contain',
              objectPosition: 'left center',
              display: 'block',
            }}
          />
        ) : (
          <span
            style={{
              color: BLUE,
              fontWeight: 800,
              fontSize: n(28),
              letterSpacing: '0.04em',
            }}
          >
            El Importador
          </span>
        )}
      </div>

      {/* Imagen principal con degradado a blanco */}
      <div style={{ position: 'relative', height: imgH, overflow: 'hidden' }}>
        {p.mainImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={p.mainImage}
            alt=""
            style={{
              width: '100%',
              height: '100%',
              objectFit: p.imageFit,
              objectPosition: p.imageFit === 'cover' ? 'top' : 'center',
              display: 'block',
            }}
          />
        ) : (
          <div
            style={{
              width: '100%',
              height: '100%',
              background: 'linear-gradient(135deg, #eff6ff, #dbeafe)',
            }}
          />
        )}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: n(200),
            background:
              'linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.55) 55%, #ffffff 100%)',
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* Contenido */}
      <div
        style={{
          padding: `${n(8)}px ${SIDE}px ${n(p.withThumbs ? 44 : 56)}px`,
        }}
      >
        <LightContent {...p} />
      </div>
    </div>
  )
}
