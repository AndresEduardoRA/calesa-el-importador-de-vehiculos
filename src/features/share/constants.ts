import { ArtFormat } from './types'

export const ART_FORMATS: ArtFormat[] = [
  { key: 'story', label: 'Story · 9:16', width: 1080, height: 1920 },
  { key: 'square', label: 'Cuadrado · 1:1', width: 1080, height: 1080 },
  { key: 'portrait', label: 'Retrato · 4:5', width: 1080, height: 1350 },
  { key: 'landscape', label: 'Horizontal', width: 1200, height: 630 },
  { key: 'wide', label: 'Wide · 16:9', width: 1920, height: 1080 },
]

// ── Layout constants (base = story, 1080×1920) ─────────────────────────────────
export const BLUE = '#465fff'
export const COPPER = '#C0823A' // legacy, ya no se usa en el render (se mantiene por compatibilidad)
export const AMBER = '#ffb020' // acento de urgencia: fecha de subasta y precio
export const AMBER_TEXT = '#3a2400' // texto sobre fondo AMBER
export const CTA_GRADIENT = 'linear-gradient(90deg,#465fff 0%,#7c4dff 100%)'
export const FONT = "-apple-system,'Helvetica Neue',Arial,sans-serif"
export const LIGHT_BG = '#ffffff' // fondo de todas las variantes (solo modo claro)
export const DARK_BG = '#0d1117' // legacy, ya no se usa (se eliminó el modo oscuro)

export const MONTHS_LONG_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

export const COMPACT_CONTENT_BASE = 640
