'use client'

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawRenderMode,
} from 'terra-draw'
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter'
import { useTheme } from '@/components/layout/theme-provider'
import {
  SATELLITE_STYLE_URL,
  usePoliticalMapDressing,
} from '@/features/configuracion/lib/use-political-map-dressing'
import type { PortFeature } from '@/features/configuracion/lib/port-area'
import type { CountryGeography } from '@/features/configuracion/lib/map-geography'
import type { Port } from '@/types/database'

export interface AreaEditorHandle {
  startDrawingZone: () => void
  cancelDrawingZone: () => void
}

export interface AreaEditorProps {
  countryGeo: CountryGeography | null
  ports: readonly Port[]
  selectedPortId: string | null
  onSelectPort: (port: Port) => void
  onAreaDrawn: (feature: PortFeature) => void
}

/**
 * El mapa de "Ampliar mapa": el mismo mapa político de la pantalla (mismas
 * capas, vía `usePoliticalMapDressing`), pero acá además vive el editor de
 * áreas — el único lugar donde se edita una, desde este tramo en adelante
 * (§2.f del plan).
 *
 * El bloque de terra-draw de acá abajo (`map.on('load')` en adelante, más el
 * imperative handle) es EXACTAMENTE el que arregló el commit `27a21ff5`
 * —movido, no reescrito—: hasta ese fix, `draw.on('finish')` nunca reabría
 * el formulario y el polígono recién dibujado se perdía siempre, así que
 * ésta es la primera vez que este código corre de verdad con datos reales.
 */
export const AreaEditor = forwardRef<AreaEditorHandle, AreaEditorProps>(
  ({ countryGeo, ports, selectedPortId, onSelectPort, onAreaDrawn }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null)
    const mapRef = useRef<maplibregl.Map | null>(null)
    const drawRef = useRef<TerraDraw | null>(null)
    const [mapReady, setMapReady] = useState(false)
    const { dark } = useTheme()

    useImperativeHandle(
      ref,
      () => ({
        startDrawingZone() {
          const draw = drawRef.current
          if (!draw) {
            return
          }
          draw.clear()
          draw.setMode('polygon')
        },
        cancelDrawingZone() {
          try {
            drawRef.current?.setMode('static')
          } catch {
            /* ignore */
          }
        },
      }),
      [],
    )

    useEffect(() => {
      if (!containerRef.current || mapRef.current) {
        return
      }

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: SATELLITE_STYLE_URL ?? {
          version: 8,
          sources: {},
          layers: [
            {
              id: 'map-background',
              type: 'background',
              paint: { 'background-color': '#d9e4f1' },
            },
          ],
        },
        center: [-63.5, -16.5],
        zoom: 3,
      })
      mapRef.current = map
      map.addControl(new maplibregl.NavigationControl(), 'top-right')

      map.on('load', () => {
        // Initialize terra-draw
        const draw = new TerraDraw({
          adapter: new TerraDrawMapLibreGLAdapter({ map }),
          modes: [
            new TerraDrawRenderMode({ modeName: 'static', styles: {} }),
            new TerraDrawPolygonMode(),
          ],
        })
        draw.start()
        drawRef.current = draw

        draw.on('finish', (id) => {
          const snapshot = draw.getSnapshot()
          const feat = snapshot.find((f) => f.id === id)
          if (feat && feat.geometry.type === 'Polygon') {
            onAreaDrawn({
              type: 'Feature',
              geometry: feat.geometry as PortFeature['geometry'],
              properties: {},
            })
          }
          // Return to static (non-drawing) mode
          try {
            draw.setMode('static')
          } catch {
            /* ignore */
          }
        })

        setMapReady(true)
      })

      return () => {
        drawRef.current?.stop()
        drawRef.current = null
        map.remove()
        mapRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    usePoliticalMapDressing({
      mapRef,
      containerRef,
      mapReady,
      countryGeo,
      ports,
      selectedPortId,
      onSelectPort,
      dark,
    })

    return (
      <div className="overflow-hidden rounded-xl border border-(--color-line) h-full">
        <div ref={containerRef} className="h-full min-h-[420px]" />
      </div>
    )
  },
)

AreaEditor.displayName = 'AreaEditor'
