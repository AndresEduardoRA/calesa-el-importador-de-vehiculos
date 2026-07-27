// ── Reusable logo badge (white, padded) ───────────────────────────────────────

export function LogoBadge({
  logoUrl,
  scale = 1,
}: {
  logoUrl: string | null
  scale?: number
}) {
  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: 14,
        padding: `${Math.round(15 * scale)}px ${Math.round(26 * scale)}px`,
        display: 'inline-flex',
        alignItems: 'center',
        boxShadow: '0 6px 28px rgba(0,0,0,0.4)',
      }}
    >
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt="Logo"
          style={{
            height: Math.round(54 * scale),
            maxWidth: Math.round(260 * scale),
            objectFit: 'contain',
            objectPosition: 'left center',
            display: 'block',
          }}
        />
      ) : (
        <span
          style={{
            color: '#1e293b',
            fontWeight: 800,
            fontSize: Math.round(30 * scale),
            letterSpacing: '0.04em',
          }}
        >
          El Importador
        </span>
      )}
    </div>
  )
}
