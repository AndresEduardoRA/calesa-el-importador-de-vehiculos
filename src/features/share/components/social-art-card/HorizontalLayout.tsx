import { COMPACT_CONTENT_BASE, FONT, LIGHT_BG } from '../../constants'
import { LogoBadge } from './LogoBadge'
import { LightContent } from './LightContent'
import { Dims, VProps } from '../../types'

// ── Layout horizontal (landscape/wide) — CLARO ───────────────────────────────
// Imagen a la izquierda, panel de contenido blanco a la derecha. La fecha de
// subasta va como texto bajo el nombre (dentro de LightContent), no como badge.

export function HorizontalLayout(p: VProps) {
  const { W, H } = p.dims
  const panelW = Math.round(W * 0.42)
  const imgW = W - panelW
  const compactScale = Math.min(
    1,
    Math.max(0.45, panelW / COMPACT_CONTENT_BASE),
  )
  const compactSide = Math.round(40 * compactScale)
  const compactDims: Dims = {
    W: panelW,
    H,
    SIDE: compactSide,
    THUMB_GAP: 0,
    THUMB_COLS: 0,
    THUMB_W: 0,
    THUMB_H: 0,
    scale: compactScale,
  }

  return (
    <div
      style={{
        width: W,
        height: H,
        display: 'flex',
        overflow: 'hidden',
        backgroundColor: LIGHT_BG,
        fontFamily: FONT,
        userSelect: 'none',
      }}
    >
      {/* Imagen — izquierda */}
      <div
        style={{
          position: 'relative',
          width: imgW,
          height: '100%',
          flexShrink: 0,
        }}
      >
        {p.mainImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={p.mainImage}
            alt=""
            style={{
              width: '100%',
              height: '100%',
              objectFit: p.imageFit,
              objectPosition: 'center',
              display: 'block',
            }}
          />
        ) : (
          <div
            style={{
              width: '100%',
              height: '100%',
              background: 'linear-gradient(135deg,#eff6ff,#dbeafe)',
            }}
          />
        )}
        {/* Degradado de la imagen hacia el panel blanco */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(to right, rgba(255,255,255,0) 70%, rgba(255,255,255,0.96) 100%)',
          }}
        />
        <div style={{ position: 'absolute', top: 28, left: 28 }}>
          <LogoBadge logoUrl={p.logoUrl} scale={0.75} />
        </div>
      </div>

      {/* Panel de contenido — derecha (blanco) */}
      <div
        style={{
          width: panelW,
          height: '100%',
          background: LIGHT_BG,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: `0 ${compactSide}px`,
        }}
      >
        <LightContent {...p} dims={compactDims} compact />
      </div>
    </div>
  )
}
