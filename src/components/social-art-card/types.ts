// Nota: ya no hay modo oscuro. Se conservan los 4 nombres de `ArtType` para no
// romper los componentes que ya los consumen, pero las variantes "-bg" ahora se
// renderizan en claro igual que las "-light" (sólo cambia si hay miniaturas).
export type ArtType =
  | "collage-light"
  | "simple-light"
  | "collage-bg"
  | "simple-bg";

export type ArtFormat = {
  key: "story" | "square" | "portrait" | "landscape" | "wide";
  label: string;
  width: number;
  height: number;
};

export interface SocialArtCardProps {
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
  width?: number;
  height?: number;
}

export interface Dims {
  W: number;
  H: number;
  SIDE: number;
  THUMB_W: number;
  THUMB_H: number;
  THUMB_GAP: number;
  THUMB_COLS: number;
  scale: number;
}

// ── Shared inner-component type ───────────────────────────────────────────────

export interface VProps {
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
  dims: Dims;
  /** Panel angosto (formatos horizontales) — oculta miniaturas y reduce paddings. */
  compact?: boolean;
}
