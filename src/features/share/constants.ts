import { ArtFormat } from './types'

/** Formatos de lienzo del editor de imagen. */
export const ART_FORMATS: ArtFormat[] = [
  { key: 'story', label: 'Story · 9:16', width: 1080, height: 1920 },
  { key: 'square', label: 'Cuadrado · 1:1', width: 1080, height: 1080 },
  { key: 'portrait', label: 'Retrato · 4:5', width: 1080, height: 1350 },
  { key: 'landscape', label: 'Horizontal', width: 1200, height: 630 },
  { key: 'wide', label: 'Wide · 16:9', width: 1920, height: 1080 },
]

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
