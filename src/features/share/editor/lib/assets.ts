import type { BackgroundSpec, EditorDoc, ShapeNode } from '../types'
import { nodeId } from './doc'

/**
 * Set fijo de fondos y efectos, sin dependencias nuevas.
 *
 * No se usa ninguna librería de imágenes libres (Unsplash, Pexels…): todas son
 * APIs con key que exigirían una llamada de red en el momento de exportar y
 * reintroducirían justo el problema de CORS que el editor acaba de cerrar. Todo
 * lo de aquí es procedural — Konva lo dibuja nativo y exporta perfecto.
 */

export interface BackgroundPreset {
  key: string
  label: string
  spec: BackgroundSpec
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  { key: 'ink', label: 'Tinta', spec: { kind: 'solid', color: '#0d1117' } },
  { key: 'white', label: 'Blanco', spec: { kind: 'solid', color: '#ffffff' } },
  {
    key: 'brand',
    label: 'Marca',
    spec: { kind: 'gradient', from: '#465fff', to: '#7c4dff', angle: 135 },
  },
  {
    key: 'night',
    label: 'Noche',
    spec: { kind: 'gradient', from: '#0d1117', to: '#1f2a44', angle: 160 },
  },
  {
    key: 'amber',
    label: 'Ámbar',
    spec: { kind: 'gradient', from: '#ffb020', to: '#f04438', angle: 120 },
  },
  {
    key: 'steel',
    label: 'Acero',
    spec: { kind: 'gradient', from: '#48526b', to: '#0d1117', angle: 180 },
  },
]

export interface EffectPreset {
  key: string
  label: string
  /** Describe cómo se construye la forma; el tamaño sale del documento. */
  build: (doc: EditorDoc) => ShapeNode
}

function fullBleed(
  doc: EditorDoc,
  gradient: { from: string; to: string; angle: number },
): ShapeNode {
  return {
    id: nodeId(),
    type: 'shape',
    shape: 'rect',
    x: 0,
    y: 0,
    width: doc.width,
    height: doc.height,
    rotation: 0,
    opacity: 1,
    fill: gradient.from,
    gradient,
    cornerRadius: 0,
  }
}

/**
 * Efectos = formas a sangre con degradado. Se añaden como un nodo más, así que
 * el usuario puede moverlos, cambiarles la opacidad o mandarlos al fondo — a
 * diferencia del arte social viejo, donde el degradado venía cocido.
 */
export const EFFECT_PRESETS: EffectPreset[] = [
  {
    key: 'scrim-bottom',
    label: 'Degradado inferior',
    build: (doc) =>
      fullBleed(doc, {
        from: 'rgba(13,17,23,0)',
        to: 'rgba(13,17,23,0.95)',
        angle: 180,
      }),
  },
  {
    key: 'scrim-top',
    label: 'Degradado superior',
    build: (doc) =>
      fullBleed(doc, {
        from: 'rgba(13,17,23,0.95)',
        to: 'rgba(13,17,23,0)',
        angle: 180,
      }),
  },
  {
    key: 'dim',
    label: 'Oscurecer',
    build: (doc) =>
      fullBleed(doc, {
        from: 'rgba(0,0,0,0.45)',
        to: 'rgba(0,0,0,0.45)',
        angle: 180,
      }),
  },
  {
    key: 'brand-wash',
    label: 'Tinte de marca',
    build: (doc) =>
      fullBleed(doc, {
        from: 'rgba(70,95,255,0.55)',
        to: 'rgba(124,77,255,0.25)',
        angle: 135,
      }),
  },
]
