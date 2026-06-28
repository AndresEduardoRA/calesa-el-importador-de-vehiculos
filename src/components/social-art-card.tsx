// import { QRCodeSVG } from "qrcode.react";
import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { fmtUsd } from "@/lib/utils";

export type ArtType =
  | "collage-light"
  | "simple-light"
  | "collage-bg"
  | "simple-bg";

interface SocialArtCardProps {
  artType: ArtType;
  vehicleName: string;
  year: number | null;
  price: number | null;
  auctionDate: string | null;
  auctionEndAt: string | null;
  images: string[];
  mainImageIndex: number;
  logoUrl: string | null;
  advisorName: string | null;
  advisorPhone: string | null;
  imageFit?: "cover" | "contain";
  displayTz?: string;
  yardTz?: string;
}

// ── Layout constants ──────────────────────────────────────────────────────────
const W = 1080;
const H = 1920;
const SIDE = 64; // horizontal padding
const BLUE = "#465fff";
const COPPER = "#C0823A";
const FONT = "-apple-system,'Helvetica Neue',Arial,sans-serif";
const LIGHT_BG = "#ffffff"; // fondo variantes "light"
const DARK_BG = "#0d1117"; // fondo variantes "bg"
const THUMB_COLS = 4;
const THUMB_GAP = 12;
const THUMB_W = Math.floor(
  (W - SIDE * 2 - THUMB_GAP * (THUMB_COLS - 1)) / THUMB_COLS,
); // 229
const THUMB_H = Math.round(THUMB_W * 0.6); // 137

// ── Helpers ───────────────────────────────────────────────────────────────────

const MONTHS_LONG_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function formatAuctionDate(
  auctionDate: string | null,
  auctionEndAt: string | null,
  displayTz = "America/La_Paz",
  yardTz = "America/Los_Angeles",
) {
  if (auctionEndAt) {
    const isUTC = auctionEndAt.includes("Z") || /[+-]\d{2}:?\d{2}$/.test(auctionEndAt);
    if (isUTC) {
      const d = new Date(auctionEndAt);
      return {
        dateStr: d.toLocaleDateString("es-BO", { day: "numeric", month: "long", timeZone: displayTz }).toUpperCase(),
        timeStr: d.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: displayTz }),
      };
    }
    const m = auctionEndAt.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (m) {
      const wc = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
      const shifted = toZonedTime(fromZonedTime(wc, yardTz), displayTz);
      const pad = (n: number) => String(n).padStart(2, "0");
      return {
        dateStr: `${shifted.getDate()} DE ${MONTHS_LONG_ES[shifted.getMonth()].toUpperCase()}`,
        timeStr: `${pad(shifted.getHours())}:${pad(shifted.getMinutes())}`,
      };
    }
  }
  if (auctionDate) {
    const m = auctionDate.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      return {
        dateStr: `${+m[3]} DE ${MONTHS_LONG_ES[+m[2] - 1].toUpperCase()}`,
        timeStr: null,
      };
    }
  }
  return { dateStr: null, timeStr: null };
}

// ── Shared inner-component type ───────────────────────────────────────────────

interface VProps {
  vehicleName: string;
  year: number | null;
  price: number | null;
  mainImage: string | null;
  thumbnails: string[];
  dateStr: string | null;
  timeStr: string | null;
  logoUrl: string | null;
  advisorName: string | null;
  cleanPhone: string | null;
  withThumbs: boolean;
  imageFit: "cover" | "contain";
}

// ── Reusable logo badge (white, padded) ───────────────────────────────────────

function LogoBadge({ logoUrl }: { logoUrl: string | null }) {
  return (
    <div
      style={{
        background: "#ffffff",
        borderRadius: 16,
        padding: "14px 24px",
        display: "inline-flex",
        alignItems: "center",
        boxShadow: "0 4px 24px rgba(0,0,0,0.35)",
      }}
    >
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt="Logo"
          style={{
            height: 54,
            maxWidth: 260,
            objectFit: "contain",
            objectPosition: "left center",
            display: "block",
          }}
        />
      ) : (
        <span
          style={{
            color: "#1e293b",
            fontWeight: 800,
            fontSize: 30,
            letterSpacing: "0.04em",
          }}
        >
          El Importador
        </span>
      )}
    </div>
  );
}

// ── Reusable dark-content block (name → advisor) ──────────────────────────────

function DarkContent(p: VProps) {
  return (
    <>
      {/* Vehicle name */}
      <div
        style={{
          color: "#ffffff",
          fontSize: 60,
          fontWeight: 800,
          lineHeight: 1.1,
          letterSpacing: "-0.02em",
          marginBottom: 20,
          textShadow: "0 2px 16px rgba(0,0,0,0.6)",
          paddingTop: 60,
        }}
      >
        {p.vehicleName}
      </div>

      {/* Copper divider */}
      <div
        style={{
          width: 80,
          height: 4,
          background: COPPER,
          borderRadius: 3,
          marginBottom: 20,
        }}
      />

      {/* Auction date */}
      {p.dateStr && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            marginBottom: p.withThumbs ? 28 : 40,
          }}
        >
          <span style={{ fontSize: 34, lineHeight: 1 }}>🔨</span>
          <div>
            <div
              style={{
                color: "#ffffff",
                fontSize: 36,
                fontWeight: 700,
                letterSpacing: "0.06em",
                lineHeight: 1.1,
                textShadow: "0 2px 12px rgba(0,0,0,0.6)",
              }}
            >
              {p.dateStr}
            </div>
            {p.timeStr && (
              <div
                style={{
                  color: "rgba(255,255,255,0.7)",
                  fontSize: 28,
                  fontWeight: 400,
                  marginTop: 4,
                }}
              >
                {p.timeStr} hs
              </div>
            )}
          </div>
        </div>
      )}

      {/* Thumbnails (collage only) */}
      {p.withThumbs && p.thumbnails.length > 0 && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: THUMB_GAP,
            marginBottom: 28,
          }}
        >
          {p.thumbnails.map((url, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i}
              src={url}
              alt=""
              style={{
                width: THUMB_W,
                height: THUMB_H,
                objectFit: "cover",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.18)",
                display: "block",
              }}
            />
          ))}
        </div>
      )}

      {/* Separator */}
      <div
        style={{
          height: 1,
          background: "rgba(255,255,255,0.14)",
          marginBottom: 22,
        }}
      />

      {/* Price */}
      <div style={{ marginBottom: 26 }}>
        <div
          style={{
            color: "rgba(255,255,255,0.55)",
            fontSize: 23,
            fontWeight: 500,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginBottom: 6,
          }}
        >
          Costo aprox. puesto en Bolivia
        </div>
        <div
          style={{
            color: BLUE,
            fontSize: 84,
            fontWeight: 900,
            letterSpacing: "-0.03em",
            lineHeight: 1,
            textShadow: "0 2px 16px rgba(0,0,0,0.5)",
          }}
        >
          {fmtUsd(p.price)}
        </div>
      </div>

      {/* CTA */}
      <div
        style={{
          background: BLUE,
          color: "#ffffff",
          fontSize: 30,
          fontWeight: 700,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          padding: "22px 40px",
          borderRadius: 12,
          textAlign: "center",
          marginBottom: 26,
        }}
      >
        Solicita tu cotización
      </div>

      {/* Advisor */}
      {(p.advisorName || p.cleanPhone) && (
        <div
          style={{
            borderTop: "1px solid rgba(255,255,255,0.14)",
            paddingTop: 20,
          }}
        >
          <div
            style={{
              color: "rgba(255,255,255,0.5)",
              fontSize: 20,
              fontWeight: 600,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              marginBottom: 6,
            }}
          >
            Tu asesor
          </div>
          {p.advisorName && (
            <div
              style={{
                color: "#ffffff",
                fontSize: 34,
                fontWeight: 600,
                marginBottom: 4,
              }}
            >
              {p.advisorName}
            </div>
          )}
          {p.cleanPhone && (
            <div style={{ color: "rgba(255,255,255,0.65)", fontSize: 28 }}>
              +{p.cleanPhone}
            </div>
          )}
        </div>
      )}
    </>
  );
}

// ── Light variant (white background, blue accent) ─────────────────────────────

function LightVariant(p: VProps) {
  const imgH = p.withThumbs ? 560 : 700;
  const nameFz = p.withThumbs ? 56 : 70;
  const priceFz = p.withThumbs ? 80 : 100;

  return (
    <div
      style={{
        width: W,
        height: H,
        background: LIGHT_BG,
        fontFamily: FONT,
        overflow: "hidden",
        userSelect: "none",
      }}
    >
      {/* Header: Logo */}
      <div
        style={{
          padding: `52px ${SIDE}px 0`,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          paddingBottom: 48,
        }}
      >
        <div style={{ paddingTop: 10 }}>
          {p.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={p.logoUrl}
              alt="Logo"
              style={{
                height: 52,
                maxWidth: 250,
                objectFit: "contain",
                objectPosition: "left center",
                display: "block",
              }}
            />
          ) : (
            <span
              style={{
                color: BLUE,
                fontWeight: 800,
                fontSize: 28,
                letterSpacing: "0.04em",
              }}
            >
              El Importador
            </span>
          )}
        </div>
      </div>

      {/* Main image with fade to white */}
      <div style={{ position: "relative", height: imgH, overflow: "hidden" }}>
        {p.mainImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={p.mainImage}
            alt=""
            style={{
              width: "100%",
              height: "100%",
              objectFit: p.imageFit,
              objectPosition: p.imageFit === "cover" ? "top" : "center",
              display: "block",
            }}
          />
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              background: "linear-gradient(135deg, #eff6ff, #dbeafe)",
            }}
          />
        )}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 200,
            background:
              "linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.55) 55%, #ffffff 100%)",
            pointerEvents: "none",
          }}
        />
      </div>

      {/* Content */}
      <div style={{ padding: `8px ${SIDE}px ${p.withThumbs ? 44 : 56}px` }}>
        <div
          style={{
            color: BLUE,
            fontSize: nameFz,
            fontWeight: 800,
            lineHeight: 1.08,
            letterSpacing: "-0.02em",
            marginBottom: 18,
            paddingTop: 48,
          }}
        >
          {p.vehicleName}
        </div>

        <div
          style={{
            width: 80,
            height: 4,
            background: BLUE,
            borderRadius: 3,
            marginBottom: 18,
          }}
        />

        {p.dateStr && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              marginBottom: p.withThumbs ? 26 : 40,
            }}
          >
            <span style={{ fontSize: 32, lineHeight: 1 }}>🔨</span>
            <div>
              <div
                style={{
                  color: "#1e293b",
                  fontSize: 32,
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  lineHeight: 1.1,
                }}
              >
                {p.dateStr}
              </div>
              {p.timeStr && (
                <div style={{ color: "#64748b", fontSize: 26, marginTop: 4 }}>
                  {p.timeStr} hs
                </div>
              )}
            </div>
          </div>
        )}

        {p.withThumbs && p.thumbnails.length > 0 && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: THUMB_GAP,
              marginBottom: 24,
            }}
          >
            {p.thumbnails.map((url, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={i}
                src={url}
                alt=""
                style={{
                  width: THUMB_W,
                  height: THUMB_H,
                  objectFit: "cover",
                  borderRadius: 10,
                  border: "1px solid #e2e8f0",
                  display: "block",
                }}
              />
            ))}
          </div>
        )}

        <div style={{ height: 1, background: "#e2e8f0", marginBottom: 22 }} />

        <div style={{ marginBottom: 22 }}>
          <div
            style={{
              color: "#94a3b8",
              fontSize: 20,
              fontWeight: 500,
              letterSpacing: "0.07em",
              textTransform: "uppercase",
              marginBottom: 6,
            }}
          >
            Costo aprox. puesto en Bolivia
          </div>
          <div
            style={{
              color: BLUE,
              fontSize: priceFz,
              fontWeight: 900,
              letterSpacing: "-0.03em",
              lineHeight: 1,
            }}
          >
            {fmtUsd(p.price)}
          </div>
        </div>

        <div
          style={{
            background: BLUE,
            color: "#ffffff",
            fontSize: 28,
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            padding: "22px 40px",
            borderRadius: 12,
            textAlign: "center",
            marginBottom: p.withThumbs ? 22 : 32,
          }}
        >
          Solicita tu cotización
        </div>

        {(p.advisorName || p.cleanPhone) && (
          <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 18 }}>
            <div
              style={{
                color: "#94a3b8",
                fontSize: 18,
                fontWeight: 600,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                marginBottom: 6,
              }}
            >
              Tu asesor
            </div>
            {p.advisorName && (
              <div
                style={{
                  color: "#1e293b",
                  fontSize: 30,
                  fontWeight: 600,
                  marginBottom: 4,
                }}
              >
                {p.advisorName}
              </div>
            )}
            {p.cleanPhone && (
              <div style={{ color: "#64748b", fontSize: 26 }}>
                +{p.cleanPhone}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Dark variant · COVER (full-bleed image + overlaid content) ────────────────

function BgCover(p: VProps) {
  return (
    <div
      style={{
        width: W,
        height: H,
        position: "relative",
        overflow: "hidden",
        backgroundColor: DARK_BG,
        fontFamily: FONT,
        userSelect: "none",
      }}
    >
      {/* Full-bleed background image */}
      {p.mainImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={p.mainImage}
          alt=""
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "top",
          }}
        />
      ) : (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(135deg,#1e3a5f 0%,#2d1b69 60%,#0d2137 100%)",
          }}
        />
      )}

      {/* Overlay para legibilidad */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(to bottom,rgba(0,0,0,0.5) 0%,rgba(0,0,0,0.08) 22%,rgba(0,0,0,0.08) 42%,rgba(0,0,0,0.55) 60%,rgba(0,0,0,0.92) 80%,#0d1117 100%)",
        }}
      />

      {/* Logo badge */}
      <div style={{ position: "absolute", top: 52, left: 52 }}>
        <LogoBadge logoUrl={p.logoUrl} />
      </div>

      {/* Content overlaid at bottom */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          padding: `0 ${SIDE}px 56px`,
        }}
      >
        <DarkContent {...p} />
      </div>
    </div>
  );
}

// ── Dark variant · CONTAIN (image full, content flows right below) ────────────

function BgContain(p: VProps) {
  return (
    <div
      style={{
        width: W,
        height: H,
        position: "relative",
        overflow: "hidden",
        backgroundColor: DARK_BG,
        fontFamily: FONT,
        display: "flex",
        flexDirection: "column",
        userSelect: "none",
      }}
    >
      {/* Image area — natural height, content follows immediately below */}
      <div style={{ position: "relative", width: "100%" }}>
        {p.mainImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={p.mainImage}
            alt=""
            style={{
              width: "100%",
              height: "auto",
              maxHeight: 1180,
              objectFit: "contain",
              objectPosition: "top center",
              display: "block",
              background: "#05070a",
            }}
          />
        ) : (
          <div
            style={{
              width: "100%",
              height: 760,
              background:
                "linear-gradient(135deg,#1e3a5f 0%,#2d1b69 60%,#0d2137 100%)",
            }}
          />
        )}

        {/* Degradado justo debajo de la imagen, hacia el fondo oscuro */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 180,
            background:
              "linear-gradient(to bottom, rgba(13,17,23,0) 0%, rgba(13,17,23,0.65) 55%, #0d1117 100%)",
            pointerEvents: "none",
          }}
        />

        {/* Logo badge sobre la imagen */}
        <div style={{ position: "absolute", top: 44, left: 44 }}>
          <LogoBadge logoUrl={p.logoUrl} />
        </div>
      </div>

      {/* Content — fluye directamente bajo la imagen (no pegado al fondo) */}
      <div style={{ padding: `8px ${SIDE}px 56px` }}>
        <DarkContent {...p} />
      </div>
    </div>
  );
}

// ── Dark variant dispatcher ───────────────────────────────────────────────────

function BgVariant(p: VProps) {
  return p.imageFit === "contain" ? <BgContain {...p} /> : <BgCover {...p} />;
}

// ── Public component ──────────────────────────────────────────────────────────

export function SocialArtCard({
  artType,
  vehicleName,
  year,
  price,
  auctionDate,
  auctionEndAt,
  images,
  mainImageIndex,
  logoUrl,
  advisorName,
  advisorPhone,
  imageFit = "cover",
  displayTz = "America/La_Paz",
  yardTz = "America/Los_Angeles",
}: SocialArtCardProps) {
  const withThumbs = artType.startsWith("collage");
  const isLight = artType.endsWith("-light");

  const safeIdx = Math.min(mainImageIndex, Math.max(0, images.length - 1));
  const mainImage = images[safeIdx] ?? null;
  const thumbnails = withThumbs
    ? images.filter((_, i) => i !== safeIdx).slice(0, 8)
    : [];

  const { dateStr, timeStr } = formatAuctionDate(
    auctionDate,
    auctionEndAt,
    displayTz,
    yardTz,
  );

  const cleanPhone = advisorPhone?.replace(/\D/g, "") || null;

  const shared: VProps = {
    vehicleName,
    year,
    price,
    mainImage,
    thumbnails,
    dateStr,
    timeStr,
    logoUrl,
    advisorName,
    cleanPhone,
    withThumbs,
    imageFit,
  };

  return isLight ? <LightVariant {...shared} /> : <BgVariant {...shared} />;
}
