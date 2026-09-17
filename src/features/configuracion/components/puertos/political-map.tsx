'use client'

import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useTheme } from '@/components/layout/theme-provider'
import {
  SATELLITE_STYLE_URL,
  usePoliticalMapDressing,
} from '@/features/configuracion/lib/use-political-map-dressing'
import { loadWorldCountryFeatures } from '@/features/configuracion/lib/world-features'
import {
  resolveCountryFromPoint,
  type ResolvedPointCountry,
} from '@/features/configuracion/lib/point-in-country'
import type {
  GeoPoint,
  NearestPortResult,
} from '@/features/configuracion/lib/geo-distance'
import type { CountryGeography } from '@/features/configuracion/lib/map-geography'
import type { Port } from '@/types/database'

const NEAREST_LINE_SOURCE = 'nearest-line'
const NEAREST_LINE_LAYER = 'nearest-line-layer'

export interface NearestQuery {
  point: GeoPoint
  near: NearestPortResult | null
}

export interface PoliticalMapProps {
  countryGeo: CountryGeography | null
  ports: readonly Port[]
  selectedPortId: string | null
  onSelectPort: (port: Port) => void
  mode: 'view' | 'placing'
  onPlacePoint: (lat: number, lng: number) => void
  /** Resultado del point-in-polygon contra `world.topo.json` para el punto
   * recién colocado — `null` si cayó fuera de los países que hoy tienen
   * geometría (mar abierto incluido). Opcional: el consumidor decide si le
   * interesa autocompletar el país del alta con esto. */
  onPointCountryResolved?: (resolved: ResolvedPointCountry | null) => void
  pendingLat: number | null
  pendingLng: number | null
  /** Clic en el mapa en modo "view": pide calcular el más cercano a ese punto. */
  onMapClick: (lat: number, lng: number) => void
  nearestQuery: NearestQuery | null
}

export function PoliticalMap({
  countryGeo,
  ports,
  selectedPortId,
  onSelectPort,
  mode,
  onPlacePoint,
  onPointCountryResolved,
  pendingLat,
  pendingLng,
  onMapClick,
  nearestQuery,
}: PoliticalMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const placingMarkerRef = useRef<maplibregl.Marker | null>(null)
  const nearestPinRef = useRef<maplibregl.Marker | null>(null)
  const nearestLabelRef = useRef<maplibregl.Marker | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const { dark } = useTheme()

  const extraFitPoints: GeoPoint[] | undefined = nearestQuery
    ? [
        nearestQuery.point,
        ...(nearestQuery.near
          ? [
              {
                lat: nearestQuery.near.port.latitude,
                lng: nearestQuery.near.port.longitude,
              },
            ]
          : []),
      ]
    : undefined

  // Init map once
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
    map.on('load', () => setMapReady(true))

    return () => {
      map.remove()
      mapRef.current = null
    }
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
    ...(extraFitPoints ? { extraFitPoints } : {}),
  })

  // Pin + línea punteada al puerto más cercano
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) {
      return
    }

    nearestPinRef.current?.remove()
    nearestPinRef.current = null
    nearestLabelRef.current?.remove()
    nearestLabelRef.current = null

    if (!nearestQuery) {
      if (map.getLayer(NEAREST_LINE_LAYER)) {
        map.removeLayer(NEAREST_LINE_LAYER)
      }
      if (map.getSource(NEAREST_LINE_SOURCE)) {
        map.removeSource(NEAREST_LINE_SOURCE)
      }
      return
    }

    const { point, near } = nearestQuery
    const copper = getComputedStyle(document.documentElement)
      .getPropertyValue('--color-copper')
      .trim()

    const pinEl = document.createElement('div')
    pinEl.style.cssText =
      'width:14px;height:14px;border-radius:50%;background:transparent;' +
      `border:2px solid ${copper};box-shadow:0 0 0 3px rgba(70,95,255,.15)`
    nearestPinRef.current = new maplibregl.Marker({ element: pinEl })
      .setLngLat([point.lng, point.lat])
      .addTo(map)

    if (near) {
      const lineFc: GeoJSON.Feature = {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: [
            [point.lng, point.lat],
            [near.port.longitude, near.port.latitude],
          ],
        },
      }
      const source = map.getSource(NEAREST_LINE_SOURCE) as
        maplibregl.GeoJSONSource | undefined
      if (source) {
        source.setData(lineFc)
      } else {
        map.addSource(NEAREST_LINE_SOURCE, { type: 'geojson', data: lineFc })
        map.addLayer({
          id: NEAREST_LINE_LAYER,
          type: 'line',
          source: NEAREST_LINE_SOURCE,
          paint: {
            'line-color': copper,
            'line-width': 1.6,
            'line-dasharray': [2, 2],
          },
        })
      }

      const midLat = (point.lat + near.port.latitude) / 2
      const midLng = (point.lng + near.port.longitude) / 2
      const labelEl = document.createElement('div')
      labelEl.style.cssText = `font:600 11px 'Geist Mono',monospace;color:${copper};pointer-events:none;text-shadow:0 1px 2px var(--color-paper)`
      labelEl.textContent = `${Math.round(near.distanceKm).toLocaleString('es-BO')} km`
      nearestLabelRef.current = new maplibregl.Marker({
        element: labelEl,
        anchor: 'bottom',
      })
        .setLngLat([midLng, midLat])
        .addTo(map)
    } else if (map.getLayer(NEAREST_LINE_LAYER)) {
      map.removeLayer(NEAREST_LINE_LAYER)
      map.removeSource(NEAREST_LINE_SOURCE)
    }
  }, [mapReady, nearestQuery])

  // Click en modo "placing" — colocar/reposicionar un puerto
  useEffect(() => {
    const map = mapRef.current
    if (!map) {
      return
    }
    if (mode !== 'placing') {
      return undefined
    }
    map.getCanvas().style.cursor = 'crosshair'
    const currentMap = map

    function onClick(e: maplibregl.MapMouseEvent) {
      const { lat, lng } = e.lngLat
      currentMap.getCanvas().style.cursor = ''
      if (placingMarkerRef.current) {
        placingMarkerRef.current.remove()
      }
      const el = document.createElement('div')
      el.style.cssText =
        'width:16px;height:16px;border-radius:50%;background:#3b82f6;border:2px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.3)'
      placingMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([lng, lat])
        .addTo(currentMap)
      onPlacePoint(lat, lng)
      if (onPointCountryResolved) {
        void loadWorldCountryFeatures().then((features) =>
          onPointCountryResolved(resolveCountryFromPoint(lat, lng, features)),
        )
      }
    }

    map.once('click', onClick)
    return () => {
      map.off('click', onClick as unknown as maplibregl.Listener)
      map.getCanvas().style.cursor = ''
    }
  }, [mode, onPlacePoint, onPointCountryResolved])

  // Click en modo "view" — calcular el más cercano al punto
  useEffect(() => {
    const map = mapRef.current
    if (!map || mode !== 'view') {
      return undefined
    }

    function onClick(e: maplibregl.MapMouseEvent) {
      onMapClick(e.lngLat.lat, e.lngLat.lng)
    }

    map.on('click', onClick)
    return () => {
      map.off('click', onClick)
    }
  }, [mode, onMapClick])

  // Se limpia el pin provisorio cuando el formulario suelta la posición
  // pendiente (guardar, cancelar).
  useEffect(() => {
    if (pendingLat === null || pendingLng === null) {
      placingMarkerRef.current?.remove()
      placingMarkerRef.current = null
    }
  }, [pendingLat, pendingLng])

  return (
    <div className="overflow-hidden rounded-xl border border-(--color-line)">
      <div ref={containerRef} style={{ height: '520px' }} />
    </div>
  )
}
