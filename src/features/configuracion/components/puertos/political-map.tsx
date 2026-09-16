'use client'

import {
  forwardRef,
  useCallback,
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
  parseArea,
  type PortFeature,
} from '@/features/configuracion/lib/port-area'
import { polygonCentroid } from '@/features/configuracion/lib/polygon-centroid'
import type { CountryGeography } from '@/features/configuracion/lib/map-geography'
import type { Port } from '@/types/database'

/** Override opcional para un fondo satelital (decisión 6 del plan) — el
 * default es el estilo político local, sin red. */
const SATELLITE_STYLE_URL = process.env.NEXT_PUBLIC_MAP_STYLE_URL || null

const WORLD_SOURCE = 'world'
const WORLD_NEIGHBORS_LAYER = 'world-neighbors'
const WORLD_FOCUS_LAYER = 'world-focus'
const OUTLINE_SOURCE = 'country-outline'
const OUTLINE_LAYER = 'country-outline'
const ADM1_SOURCE = 'adm1'
const ADM1_FILL_LAYER = 'adm1-fill'
const ADM1_LINE_LAYER = 'adm1-line'
const AREAS_SOURCE = 'ports-areas'
const AREAS_FILL = 'ports-areas-fill'
const AREAS_LINE = 'ports-areas-line'

const TINT_COUNT = 6
/** `> 900` en el sistema de coordenadas de pantalla del mockup (`Puertos.html:1949`).
 * Acá el filtro es sobre el área en grados² del polígono ya simplificado a
 * 1e4 — mismo criterio (no rotular divisiones minúsculas), umbral reescalado
 * a mano contra los archivos generados. */
const MIN_LABEL_AREA_DEG2 = 0.03

interface MapTokens {
  water: string
  neighbor: string
  focus: string
  admLine: string
  outline: string
  city: string
  portOff: string
  tints: string[]
}

function readMapTokens(): MapTokens {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string) => style.getPropertyValue(name).trim()
  return {
    water: read('--map-water'),
    neighbor: read('--map-neighbor'),
    focus: read('--map-focus'),
    admLine: read('--map-adm-line'),
    outline: read('--map-outline'),
    city: read('--map-city'),
    portOff: read('--map-port-off'),
    tints: Array.from({ length: TINT_COUNT }, (_, i) =>
      read(`--map-tint-${i + 1}`),
    ),
  }
}

interface Adm1Feature {
  type: 'Feature'
  geometry: {
    type: 'Polygon' | 'MultiPolygon'
    coordinates: number[][][] | number[][][][]
  }
  properties: { name: string }
}

interface WorldFeature {
  type: 'Feature'
  geometry: {
    type: 'Polygon' | 'MultiPolygon'
    coordinates: number[][][] | number[][][][]
  }
  properties: { cc: string }
  id?: string | number
}

async function fetchTopoFeatures<T>(
  url: string,
  objectName: string,
): Promise<T[]> {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`No se pudo cargar ${url}`)
  }
  const topo = await res.json()
  const topojson = await import('topojson-client')
  const object = topo.objects[objectName]
  if (!object) {
    return []
  }
  const fc = topojson.feature(topo, object) as unknown as {
    type: 'FeatureCollection'
    features: T[]
  }
  return fc.features
}

const worldCache = new Map<string, Promise<WorldFeature[]>>()
const adm1Cache = new Map<string, Promise<Adm1Feature[]>>()

function loadWorld(): Promise<WorldFeature[]> {
  let cached = worldCache.get('world')
  if (!cached) {
    cached = fetchTopoFeatures<WorldFeature>(
      '/geo/world.topo.json',
      'countries',
    )
    worldCache.set('world', cached)
  }
  return cached
}

function loadAdm1(adm1: 'US' | 'CL'): Promise<Adm1Feature[]> {
  let cached = adm1Cache.get(adm1)
  if (!cached) {
    const file = adm1 === 'US' ? 'adm1-US' : 'adm1-CL'
    const objectName = adm1 === 'US' ? 'states' : 'regions'
    cached = fetchTopoFeatures<Adm1Feature>(
      `/geo/${file}.topo.json`,
      objectName,
    )
    adm1Cache.set(adm1, cached)
  }
  return cached
}

function loadUsNation(): Promise<WorldFeature[]> {
  const key = 'us-nation'
  let cached = worldCache.get(key)
  if (!cached) {
    cached = fetchTopoFeatures<WorldFeature>('/geo/adm1-US.topo.json', 'nation')
    worldCache.set(key, cached)
  }
  return cached
}

function ringDegreeArea(geometry: Adm1Feature['geometry']): number {
  const polygons =
    geometry.type === 'Polygon'
      ? [geometry.coordinates as number[][][]]
      : (geometry.coordinates as number[][][][])
  let total = 0
  for (const polygon of polygons) {
    const ring = polygon[0]
    if (!ring) {
      continue
    }
    let sum = 0
    for (let i = 0; i < ring.length - 1; i++) {
      const [x0, y0] = ring[i]!
      const [x1, y1] = ring[i + 1]!
      sum += x0! * y1! - x1! * y0!
    }
    total += Math.abs(sum / 2)
  }
  return total
}

export interface PoliticalMapHandle {
  startDrawingZone: () => void
  cancelDrawingZone: () => void
}

export interface PoliticalMapProps {
  countryGeo: CountryGeography | null
  ports: readonly Port[]
  selectedPortId: string | null
  onSelectPort: (port: Port) => void
  mode: 'view' | 'placing' | 'drawing'
  onPlacePoint: (lat: number, lng: number) => void
  pendingLat: number | null
  pendingLng: number | null
  onAreaDrawn: (feature: PortFeature) => void
}

export const PoliticalMap = forwardRef<PoliticalMapHandle, PoliticalMapProps>(
  (
    {
      countryGeo,
      ports,
      selectedPortId,
      onSelectPort,
      mode,
      onPlacePoint,
      pendingLat,
      pendingLng,
      onAreaDrawn,
    },
    ref,
  ) => {
    const containerRef = useRef<HTMLDivElement>(null)
    const mapRef = useRef<maplibregl.Map | null>(null)
    const drawRef = useRef<TerraDraw | null>(null)
    const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map())
    const labelMarkersRef = useRef<maplibregl.Marker[]>([])
    const placingMarkerRef = useRef<maplibregl.Marker | null>(null)
    const lastBoundsRef = useRef<maplibregl.LngLatBoundsLike | null>(null)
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

      map.on('load', () => {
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
          try {
            draw.setMode('static')
          } catch {
            /* ignore */
          }
        })

        setMapReady(true)
      })

      const markers = markersRef.current
      const labelMarkers = labelMarkersRef.current

      return () => {
        drawRef.current?.stop()
        drawRef.current = null
        markers.forEach((m) => m.remove())
        markers.clear()
        labelMarkers.forEach((m) => m.remove())
        labelMarkers.length = 0
        map.remove()
        mapRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // Apply --map-* tokens to paint properties. Re-runs on theme toggle.
    const applyTokens = useCallback(() => {
      const map = mapRef.current
      if (!map) {
        return
      }
      const tokens = readMapTokens()
      const setPaint = (layer: string, prop: string, value: unknown) => {
        if (map.getLayer(layer)) {
          map.setPaintProperty(layer, prop, value)
        }
      }
      if (!SATELLITE_STYLE_URL) {
        setPaint('map-background', 'background-color', tokens.water)
      }
      setPaint(WORLD_NEIGHBORS_LAYER, 'fill-color', tokens.neighbor)
      // La costura entre vecinos se pinta del color del agua: un gap fino,
      // no un acento — en oscuro un borde blanco fijo quedaba gritando.
      setPaint(WORLD_NEIGHBORS_LAYER, 'fill-outline-color', tokens.water)
      setPaint(WORLD_FOCUS_LAYER, 'fill-color', tokens.focus)
      setPaint(OUTLINE_LAYER, 'line-color', tokens.outline)
      setPaint(ADM1_LINE_LAYER, 'line-color', tokens.admLine)
      setPaint(ADM1_FILL_LAYER, 'fill-color', [
        'match',
        ['get', 'tintIndex'],
        0,
        tokens.tints[0]!,
        1,
        tokens.tints[1]!,
        2,
        tokens.tints[2]!,
        3,
        tokens.tints[3]!,
        4,
        tokens.tints[4]!,
        tokens.tints[5]!,
      ])
      return tokens
    }, [])

    useEffect(() => {
      if (!mapReady) {
        return
      }
      applyTokens()
    }, [mapReady, dark, applyTokens])

    // Load & render the geography for the active country
    useEffect(() => {
      const map = mapRef.current
      if (!map || !mapReady) {
        return
      }
      let cancelled = false

      async function render() {
        const activeMap = mapRef.current
        if (!activeMap) {
          return
        }
        const activeCc = countryGeo?.cc ?? null

        // Vecinos + foco: sólo si el país resuelve contra la geometría
        // versionada. Sin geometría, el mapa degrada a mundo + puertos, sin
        // contornos ni divisiones (§2.d del plan).
        const world = activeCc ? await loadWorld() : []
        if (cancelled || !activeMap) {
          return
        }

        const worldFc: GeoJSON.FeatureCollection = {
          type: 'FeatureCollection',
          features: world.map((f) => ({
            ...f,
          })) as unknown as GeoJSON.Feature[],
        }
        const worldSource = activeMap.getSource(WORLD_SOURCE) as
          maplibregl.GeoJSONSource | undefined
        if (worldSource) {
          worldSource.setData(worldFc)
        } else {
          activeMap.addSource(WORLD_SOURCE, { type: 'geojson', data: worldFc })
          activeMap.addLayer({
            id: WORLD_NEIGHBORS_LAYER,
            type: 'fill',
            source: WORLD_SOURCE,
            paint: {},
          })
          activeMap.addLayer({
            id: WORLD_FOCUS_LAYER,
            type: 'fill',
            source: WORLD_SOURCE,
            filter: ['==', ['get', 'cc'], '__none__'],
            paint: {},
          })
        }
        // EE. UU. no muestra vecinos: se encuadra en los 48 contiguos y el
        // mundo alrededor no aporta nada (§1.d/§2.d del mockup traducido).
        activeMap.setFilter(
          WORLD_NEIGHBORS_LAYER,
          activeCc && activeCc !== 'US'
            ? ['!=', ['get', 'cc'], activeCc]
            : ['==', ['get', 'cc'], '__none__'],
        )
        activeMap.setFilter(
          WORLD_FOCUS_LAYER,
          activeCc
            ? ['==', ['get', 'cc'], activeCc]
            : ['==', ['get', 'cc'], '__none__'],
        )

        // Contorno + divisiones internas
        let outlineFeature: WorldFeature | null =
          world.find((f) => f.properties.cc === activeCc) ?? null
        let adm1Features: Adm1Feature[] = []
        if (countryGeo?.adm1 === 'US') {
          const [nation, states] = await Promise.all([
            loadUsNation(),
            loadAdm1('US'),
          ])
          if (cancelled) {
            return
          }
          outlineFeature = nation[0] ?? outlineFeature
          adm1Features = states
        } else if (countryGeo?.adm1 === 'CL') {
          adm1Features = await loadAdm1('CL')
          if (cancelled) {
            return
          }
        }

        const outlineFc: GeoJSON.FeatureCollection = {
          type: 'FeatureCollection',
          features: outlineFeature
            ? [outlineFeature as unknown as GeoJSON.Feature]
            : [],
        }
        const outlineSource = activeMap.getSource(OUTLINE_SOURCE) as
          maplibregl.GeoJSONSource | undefined
        if (outlineSource) {
          outlineSource.setData(outlineFc)
        } else {
          activeMap.addSource(OUTLINE_SOURCE, {
            type: 'geojson',
            data: outlineFc,
          })
          activeMap.addLayer({
            id: OUTLINE_LAYER,
            type: 'line',
            source: OUTLINE_SOURCE,
            paint: { 'line-width': 1.4 },
          })
        }

        const adm1WithTint = adm1Features.map((f, i) => ({
          ...f,
          properties: { ...f.properties, tintIndex: i % TINT_COUNT },
        }))
        const adm1Fc: GeoJSON.FeatureCollection = {
          type: 'FeatureCollection',
          features: adm1WithTint as unknown as GeoJSON.Feature[],
        }
        const adm1Source = activeMap.getSource(ADM1_SOURCE) as
          maplibregl.GeoJSONSource | undefined
        if (adm1Source) {
          adm1Source.setData(adm1Fc)
        } else {
          activeMap.addSource(ADM1_SOURCE, { type: 'geojson', data: adm1Fc })
          activeMap.addLayer({
            id: ADM1_FILL_LAYER,
            type: 'fill',
            source: ADM1_SOURCE,
            paint: {},
          })
          activeMap.addLayer({
            id: ADM1_LINE_LAYER,
            type: 'line',
            source: ADM1_SOURCE,
            paint: { 'line-width': 0.7 },
          })
        }
        applyTokens()

        // Etiquetas de división — Marker de DOM, no capa `symbol` (§1.d): no
        // hay servidor de glifos local y sus `paint` no leen tokens CSS.
        labelMarkersRef.current.forEach((m) => m.remove())
        labelMarkersRef.current = []
        const tokens = readMapTokens()
        for (const feat of adm1Features) {
          if (ringDegreeArea(feat.geometry) <= MIN_LABEL_AREA_DEG2) {
            continue
          }
          const centroid = polygonCentroid(
            feat.geometry as
              | { type: 'Polygon'; coordinates: number[][][] }
              | { type: 'MultiPolygon'; coordinates: number[][][][] },
          )
          if (!centroid) {
            continue
          }
          const el = document.createElement('div')
          el.style.cssText = `font:600 10px 'Geist',sans-serif;color:${tokens.admLine};white-space:nowrap;pointer-events:none;text-shadow:0 1px 2px rgba(0,0,0,0.15)`
          const name = feat.properties.name
          el.textContent = name.length > 18 ? `${name.slice(0, 17)}…` : name
          labelMarkersRef.current.push(
            new maplibregl.Marker({ element: el, anchor: 'center' })
              .setLngLat(centroid)
              .addTo(activeMap),
          )
        }

        // Ciudades de referencia — se saltean si un puerto de la pestaña
        // activa está a menos de 70 km (el pin y su código ganan).
        if (countryGeo) {
          for (const city of countryGeo.cities) {
            const nearPort = ports.some((p) => {
              const R = 6371
              const t = Math.PI / 180
              const dLat = (p.latitude - city.lat) * t
              const dLng = (p.longitude - city.lng) * t
              const s =
                Math.sin(dLat / 2) ** 2 +
                Math.cos(city.lat * t) *
                  Math.cos(p.latitude * t) *
                  Math.sin(dLng / 2) ** 2
              return 2 * R * Math.asin(Math.sqrt(s)) < 70
            })
            if (nearPort) {
              continue
            }
            const el = document.createElement('div')
            el.style.cssText =
              'display:flex;align-items:center;gap:5px;pointer-events:none'
            el.innerHTML = `<span style="height:9px;width:9px;border-radius:9999px;border:1px solid ${tokens.city};background:var(--color-surface)"></span><span style="font:400 11px 'Geist',sans-serif;color:${tokens.city};white-space:nowrap">${city.name}</span>`
            labelMarkersRef.current.push(
              new maplibregl.Marker({ element: el, anchor: 'left' })
                .setLngLat([city.lng, city.lat])
                .addTo(activeMap),
            )
          }
        }

        activeMap.resize()

        // Encuadre. Sin geometría (país no resuelto), se arma desde el bbox
        // de los puertos de la pestaña — nunca un mapa vacío (§2.d).
        let bounds: maplibregl.LngLatBoundsLike | null
        let fitOptions: maplibregl.FitBoundsOptions = {
          padding: 24,
          duration: 0,
        }
        if (countryGeo) {
          bounds = countryGeo.bbox
        } else if (ports.length > 0) {
          let minLng = Infinity
          let minLat = Infinity
          let maxLng = -Infinity
          let maxLat = -Infinity
          for (const p of ports) {
            minLng = Math.min(minLng, p.longitude)
            maxLng = Math.max(maxLng, p.longitude)
            minLat = Math.min(minLat, p.latitude)
            maxLat = Math.max(maxLat, p.latitude)
          }
          bounds = [
            [minLng - 1, minLat - 1],
            [maxLng + 1, maxLat + 1],
          ]
          fitOptions = { ...fitOptions, maxZoom: 8 }
        } else {
          bounds = null
        }
        lastBoundsRef.current = bounds
        if (bounds) {
          activeMap.fitBounds(bounds, fitOptions)
          // El contenedor puede no estar en su tamaño final todavía (layout
          // recién asentando, ej. al entrar directo a la pantalla en mobile):
          // un resize()+fitBounds() en el próximo frame corrige el caso en
          // que el primero calculó contra un ancho/alto transitorio.
          requestAnimationFrame(() => {
            if (mapRef.current !== activeMap) {
              return
            }
            activeMap.resize()
            activeMap.fitBounds(bounds, fitOptions)
          })
        }
      }

      void render()
      return () => {
        cancelled = true
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, countryGeo, countryGeo?.cc])

    // Polygon areas
    const syncPolygons = useCallback(() => {
      const map = mapRef.current
      if (!map || !map.isStyleLoaded()) {
        return
      }
      const features: GeoJSON.Feature[] = ports
        .map((p) => {
          const f = parseArea(p.area)
          if (!f) {
            return null
          }
          return {
            ...f,
            properties: {
              color: p.color,
              is_available: p.is_available,
              port_id: p.id,
            },
          } as GeoJSON.Feature
        })
        .filter((f): f is GeoJSON.Feature => f !== null)
      const collection: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features,
      }
      const existing = map.getSource(AREAS_SOURCE) as
        maplibregl.GeoJSONSource | undefined
      if (existing) {
        existing.setData(collection)
      } else {
        map.addSource(AREAS_SOURCE, { type: 'geojson', data: collection })
        map.addLayer({
          id: AREAS_FILL,
          type: 'fill',
          source: AREAS_SOURCE,
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': ['case', ['get', 'is_available'], 0.15, 0.07],
          },
        })
        map.addLayer({
          id: AREAS_LINE,
          type: 'line',
          source: AREAS_SOURCE,
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 2,
            'line-opacity': ['case', ['get', 'is_available'], 1, 0.4],
            'line-dasharray': [
              'case',
              ['get', 'is_available'],
              ['literal', [1, 0]],
              ['literal', [3, 3]],
            ],
          },
        })
      }
    }, [ports])

    // Port markers — punto de color + código al lado (mockup), no la gota de antes
    const syncMarkers = useCallback(() => {
      const map = mapRef.current
      if (!map) {
        return
      }
      const tokens = readMapTokens()
      const currentIds = new Set(ports.map((p) => p.id))
      markersRef.current.forEach((m, id) => {
        if (!currentIds.has(id)) {
          m.remove()
          markersRef.current.delete(id)
        }
      })

      for (const port of ports) {
        const selected = port.id === selectedPortId
        const dotColor = port.is_available ? port.color : tokens.portOff
        const size = selected ? 15 : 11
        const existing = markersRef.current.get(port.id)
        if (existing) {
          existing.setLngLat([port.longitude, port.latitude])
          const el = existing.getElement()
          el.innerHTML = markerInnerHtml(dotColor, port.code, size, selected)
          continue
        }
        const el = document.createElement('div')
        el.style.cssText =
          'display:flex;align-items:center;gap:6px;cursor:pointer'
        el.innerHTML = markerInnerHtml(dotColor, port.code, size, selected)
        el.addEventListener('click', (e) => {
          e.stopPropagation()
          onSelectPort(port)
        })
        const marker = new maplibregl.Marker({ element: el, anchor: 'left' })
          .setLngLat([port.longitude, port.latitude])
          .addTo(map)
        markersRef.current.set(port.id, marker)
      }
    }, [ports, selectedPortId, onSelectPort])

    useEffect(() => {
      if (!mapReady) {
        return
      }
      syncMarkers()
      syncPolygons()
    }, [mapReady, syncMarkers, syncPolygons])

    // Click en modo "placing"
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

      function onMapClick(e: maplibregl.MapMouseEvent) {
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
      }

      map.once('click', onMapClick)
      return () => {
        map.off('click', onMapClick as unknown as maplibregl.Listener)
        map.getCanvas().style.cursor = ''
      }
    }, [mode, onPlacePoint])

    // Se limpia el pin provisorio cuando el formulario suelta la posición
    // pendiente (guardar, cancelar) — placingMarkerRef vive del efecto de
    // "placing" de arriba, pero ese efecto no corre de nuevo al cerrar el
    // formulario si `mode` ya volvió a 'view'.
    useEffect(() => {
      if (pendingLat === null || pendingLng === null) {
        placingMarkerRef.current?.remove()
        placingMarkerRef.current = null
      }
    }, [pendingLat, pendingLng])

    // El contenedor puede cambiar de tamaño sin que React vuelva a correr
    // el efecto de encuadre: breakpoint mobile/desktop, sidebar que se
    // colapsa, el padre que estuvo oculto (modal/tab). Sin este observer,
    // el mapa queda con el zoom/centro calculado contra un tamaño viejo —
    // es lo que dejaba a Chile corrido a una esquina al entrar directo en
    // mobile, con el resto del lienzo en blanco.
    useEffect(() => {
      const container = containerRef.current
      if (!container) {
        return
      }
      let frame: number | null = null
      const observer = new ResizeObserver(() => {
        if (frame !== null) {
          cancelAnimationFrame(frame)
        }
        frame = requestAnimationFrame(() => {
          const map = mapRef.current
          if (!map) {
            return
          }
          map.resize()
          if (lastBoundsRef.current) {
            map.fitBounds(lastBoundsRef.current, { padding: 24, duration: 0 })
          }
        })
      })
      observer.observe(container)
      return () => {
        observer.disconnect()
        if (frame !== null) {
          cancelAnimationFrame(frame)
        }
      }
    }, [])

    return (
      <div className="overflow-hidden rounded-xl border border-(--color-line)">
        <div ref={containerRef} style={{ height: '520px' }} />
      </div>
    )
  },
)

PoliticalMap.displayName = 'PoliticalMap'

function markerInnerHtml(
  color: string,
  code: string | null,
  size: number,
  selected: boolean,
): string {
  const dot = `<span style="height:${size}px;width:${size}px;border-radius:9999px;border:2px solid #fff;box-shadow:0 0 0 1px var(--color-line-strong),0 2px 4px rgba(0,0,0,.25);background:${color};display:block"></span>`
  const label = code
    ? `<span style="font:${selected ? '700' : '600'} 11px 'Geist',sans-serif;color:var(--color-ink${selected ? '' : '-soft'});white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.1)">${code}</span>`
    : ''
  return dot + label
}
