'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawRenderMode,
} from 'terra-draw'
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter'
import { toast } from 'sonner'
import {
  Plus,
  Pencil,
  Trash2,
  ToggleLeft,
  ToggleRight,
  Loader2,
  MapPin,
  Check,
  X,
  Anchor,
  Pentagon,
} from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { ColorPicker } from '@/components/ui/color-picker'
import {
  createPort,
  updatePort,
  deletePort,
  togglePortAvailability,
} from '@/features/configuracion/actions/port-actions'
import type { Port, Json } from '@/types/database'

const MAP_STYLE =
  process.env.NEXT_PUBLIC_MAP_STYLE_URL ??
  'https://demotiles.maplibre.org/style.json'
const DEFAULT_CENTER: [number, number] = [-63.5, -16.5]
const DEFAULT_ZOOM = 4

const PRESET_COLORS = [
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#06b6d4',
  '#64748b',
  '#a16207',
]

type PortFeature = {
  type: 'Feature'
  geometry: { type: 'Polygon'; coordinates: number[][][] }
  properties: Record<string, unknown>
}

function parseArea(area: Json | null): PortFeature | null {
  if (!area || typeof area !== 'object' || Array.isArray(area)) {
    return null
  }
  const a = area as Record<string, unknown>
  if (a.type === 'Feature') {
    return a as unknown as PortFeature
  }
  if (a.type === 'Polygon') {
    return {
      type: 'Feature',
      geometry: a as unknown as PortFeature['geometry'],
      properties: {},
    }
  }
  return null
}

const AREAS_SOURCE = 'ports-areas'
const AREAS_FILL = 'ports-areas-fill'
const AREAS_LINE = 'ports-areas-line'

export default function PortsMap({
  userId,
  initialPorts,
}: {
  userId: string
  initialPorts: Port[]
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const drawRef = useRef<TerraDraw | null>(null)
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map())
  const placingMarkerRef = useRef<maplibregl.Marker | null>(null)

  const [mapReady, setMapReady] = useState(false)
  const [ports, setPorts] = useState<Port[]>(initialPorts)
  const [mode, setMode] = useState<'view' | 'placing' | 'drawing'>('view')
  const [selectedPort, setSelectedPort] = useState<Port | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create')
  const [confirmDelete, setConfirmDelete] = useState<Port | null>(null)
  const [deleteImpact, setDeleteImpact] = useState<{
    shipments: number
    vehicles: number
  } | null>(null)
  const [forceDeleteAck, setForceDeleteAck] = useState(false)
  const [saving, setSaving] = useState(false)

  // Pending position for new/edited port
  const [pendingLat, setPendingLat] = useState<number | null>(null)
  const [pendingLng, setPendingLng] = useState<number | null>(null)
  const [pendingArea, setPendingArea] = useState<PortFeature | null>(null)

  // Form fields
  const [fName, setFName] = useState('')
  const [fCode, setFCode] = useState('')
  const [fCountry, setFCountry] = useState('')
  const [fCity, setFCity] = useState('')
  const [fAddress, setFAddress] = useState('')
  const [fNotes, setFNotes] = useState('')
  const [fColor, setFColor] = useState(PRESET_COLORS[0]!)
  const [fAvailable, setFAvailable] = useState(true)

  // Update polygon layers whenever ports change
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

  // Update HTML markers whenever ports change
  const syncMarkers = useCallback(() => {
    const map = mapRef.current
    if (!map) {
      return
    }

    // Remove stale markers
    const currentIds = new Set(ports.map((p) => p.id))
    markersRef.current.forEach((m, id) => {
      if (!currentIds.has(id)) {
        m.remove()
        markersRef.current.delete(id)
      }
    })

    // Add or update markers
    for (const port of ports) {
      const existing = markersRef.current.get(port.id)
      if (existing) {
        existing.setLngLat([port.longitude, port.latitude])
        // Update colour in the DOM element
        const el = existing.getElement()
        el.style.background = port.is_available ? port.color : '#94a3b8'
        el.style.opacity = port.is_available ? '1' : '0.6'
        continue
      }

      const el = document.createElement('div')
      el.style.cssText = [
        'width:26px',
        'height:26px',
        'border-radius:50% 50% 50% 0',
        'transform:rotate(-45deg)',
        `background:${port.is_available ? port.color : '#94a3b8'}`,
        'border:2px solid white',
        'box-shadow:0 2px 6px rgba(0,0,0,0.35)',
        'cursor:pointer',
        `opacity:${port.is_available ? 1 : 0.6}`,
        'transition:transform 0.15s',
      ].join(';')
      el.addEventListener('mouseenter', () => {
        el.style.transform = 'rotate(-45deg) scale(1.15)'
      })
      el.addEventListener('mouseleave', () => {
        el.style.transform = 'rotate(-45deg) scale(1)'
      })

      const marker = new maplibregl.Marker({
        element: el,
        anchor: 'bottom-left',
      })
        .setLngLat([port.longitude, port.latitude])
        .addTo(map)

      el.addEventListener('click', (e) => {
        e.stopPropagation()
        setSelectedPort(port)
      })

      markersRef.current.set(port.id, marker)
    }
  }, [ports])

  // Initialize map on mount
  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return
    }

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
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
          setPendingArea({
            type: 'Feature',
            geometry: feat.geometry as PortFeature['geometry'],
            properties: {},
          })
          // startDrawingZone() cierra el formulario para destapar el mapa;
          // sin reabrirlo acá, el polígono recién trazado queda en estado
          // pero no hay ningún botón "Guardar cambios" visible para
          // persistirlo, y la próxima apertura del formulario lo pisa con
          // el área guardada en la base (openEditForm/openCreateForm).
          setFormOpen(true)
        }
        // Return to static (non-drawing) mode
        try {
          draw.setMode('static')
        } catch {
          /* ignore */
        }
        setMode('view')
      })

      setMapReady(true)
    })

    const markers = markersRef.current

    return () => {
      drawRef.current?.stop()
      drawRef.current = null
      markers.forEach((m) => m.remove())
      markers.clear()
      map.remove()
      mapRef.current = null
    }
  }, [])

  // Sync map layers after map is ready or ports change
  useEffect(() => {
    if (!mapReady) {
      return
    }
    syncMarkers()
    syncPolygons()
  }, [mapReady, syncMarkers, syncPolygons])

  // Handle map click in "placing" mode
  useEffect(() => {
    const map = mapRef.current
    if (!map) {
      return
    }

    if (mode === 'placing') {
      map.getCanvas().style.cursor = 'crosshair'
      const currentMap = map

      function onMapClick(e: maplibregl.MapMouseEvent) {
        const { lat, lng } = e.lngLat
        setPendingLat(lat)
        setPendingLng(lng)
        currentMap.getCanvas().style.cursor = ''

        // Show a temporary marker
        if (placingMarkerRef.current) {
          placingMarkerRef.current.remove()
        }
        const el = document.createElement('div')
        el.style.cssText =
          'width:16px;height:16px;border-radius:50%;background:#3b82f6;border:2px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.3)'
        placingMarkerRef.current = new maplibregl.Marker({ element: el })
          .setLngLat([lng, lat])
          .addTo(currentMap)

        setMode('view')
        setFormOpen(true)
      }

      map.once('click', onMapClick)
      return () => {
        map.off('click', onMapClick as unknown as maplibregl.Listener)
        map.getCanvas().style.cursor = ''
      }
    }
    return undefined
  }, [mode])

  function openCreateForm() {
    setFormMode('create')
    setSelectedPort(null)
    setPendingArea(null)
    setPendingLat(null)
    setPendingLng(null)
    setFName('')
    setFCode('')
    setFCountry('')
    setFCity('')
    setFAddress('')
    setFNotes('')
    setFColor(PRESET_COLORS[0]!)
    setFAvailable(true)
    setMode('placing')
  }

  function openEditForm(port: Port) {
    setFormMode('edit')
    setSelectedPort(port)
    setPendingLat(port.latitude)
    setPendingLng(port.longitude)
    setPendingArea(parseArea(port.area))
    setFName(port.name)
    setFCode(port.code ?? '')
    setFCountry(port.country ?? '')
    setFCity(port.city ?? '')
    setFAddress(port.address ?? '')
    setFNotes(port.notes ?? '')
    setFColor(port.color)
    setFAvailable(port.is_available)
    setFormOpen(true)
  }

  function startDrawingZone() {
    const draw = drawRef.current
    if (!draw) {
      return
    }
    draw.clear()
    draw.setMode('polygon')
    setMode('drawing')
    setFormOpen(false)
  }

  function closeForm() {
    setFormOpen(false)
    placingMarkerRef.current?.remove()
    placingMarkerRef.current = null
    if (mode === 'placing') {
      setMode('view')
    }
  }

  async function handleSave() {
    if (!fName.trim()) {
      toast.error('El nombre es obligatorio')
      return
    }
    if (pendingLat === null || pendingLng === null) {
      toast.error('Coloca el marcador en el mapa primero')
      return
    }
    setSaving(true)

    const payload = {
      name: fName.trim(),
      code: fCode.trim() || null,
      country: fCountry.trim() || null,
      city: fCity.trim() || null,
      address: fAddress.trim() || null,
      notes: fNotes.trim() || null,
      latitude: pendingLat,
      longitude: pendingLng,
      area: (pendingArea as unknown as Json) ?? null,
      color: fColor,
      is_available: fAvailable,
    }

    let res
    if (formMode === 'create') {
      res = await createPort(payload)
    } else {
      res = await updatePort(selectedPort!.id, payload)
    }

    setSaving(false)

    if (res.error) {
      toast.error(res.error)
      return
    }

    toast.success(
      formMode === 'create' ? 'Puerto creado' : 'Puerto actualizado',
    )

    // Optimistic update
    if (formMode === 'create') {
      setPorts((prev) => [
        ...prev,
        {
          ...payload,
          id: crypto.randomUUID(),
          created_by: userId,
          updated_by: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ])
    } else {
      setPorts((prev) =>
        prev.map((p) =>
          p.id === selectedPort!.id
            ? { ...p, ...payload, updated_by: userId }
            : p,
        ),
      )
    }

    closeForm()
    setSelectedPort(null)
    placingMarkerRef.current?.remove()
    placingMarkerRef.current = null
  }

  async function handleToggle(port: Port) {
    const res = await togglePortAvailability(port.id, !port.is_available)
    if (res.error) {
      toast.error(res.error)
      return
    }
    const label = !port.is_available ? 'disponible' : 'no disponible'
    toast.success(`Puerto marcado como ${label}`)
    setPorts((prev) =>
      prev.map((p) =>
        p.id === port.id ? { ...p, is_available: !p.is_available } : p,
      ),
    )
    setSelectedPort((prev) =>
      prev?.id === port.id
        ? { ...prev, is_available: !prev.is_available }
        : prev,
    )
  }

  async function handleDelete(force = false) {
    if (!confirmDelete) {
      return
    }
    setSaving(true)
    const res = await deletePort(
      confirmDelete.id,
      force ? { force: true } : undefined,
    )
    setSaving(false)

    if ('needsConfirmation' in res && res.needsConfirmation) {
      setDeleteImpact({ shipments: res.shipments, vehicles: res.vehicles })
      return
    }
    if ('error' in res && res.error) {
      toast.error(res.error)
      return
    }

    toast.success('Puerto eliminado')
    setPorts((prev) => prev.filter((p) => p.id !== confirmDelete.id))
    if (selectedPort?.id === confirmDelete.id) {
      setSelectedPort(null)
    }
    markersRef.current.get(confirmDelete.id)?.remove()
    markersRef.current.delete(confirmDelete.id)
    closeDeleteConfirm()
  }

  async function handleDisableInstead() {
    if (!confirmDelete || !confirmDelete.is_available) {
      return
    }
    await handleToggle(confirmDelete)
    closeDeleteConfirm()
  }

  function closeDeleteConfirm() {
    setConfirmDelete(null)
    setDeleteImpact(null)
    setForceDeleteAck(false)
  }

  // Map needs resize when rendered inside a parent that was hidden (modal/tab)
  useEffect(() => {
    if (!mapReady) {
      return
    }
    const timer = setTimeout(() => mapRef.current?.resize(), 50)
    return () => clearTimeout(timer)
  }, [mapReady])

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Anchor size={16} className="text-(--color-copper)" />
          <span className="font-semibold">Puertos</span>
          <span className="text-xs text-(--color-ink-faint)">
            ({ports.length} {ports.length === 1 ? 'registro' : 'registros'})
          </span>
        </div>

        <div className="flex items-center gap-2">
          {mode === 'placing' && (
            <span className="text-xs text-(--color-copper) animate-pulse">
              Haz clic en el mapa para colocar el puerto…
            </span>
          )}
          {mode === 'drawing' && (
            <span className="text-xs text-(--color-copper) animate-pulse">
              Dibuja la zona (doble clic para cerrar)…
            </span>
          )}
          {mode !== 'placing' && mode !== 'drawing' && (
            <button
              type="button"
              onClick={openCreateForm}
              className="btn btn-copper btn-sm"
            >
              <Plus size={14} /> Nuevo puerto
            </button>
          )}
          {mode === 'placing' && (
            <button
              type="button"
              onClick={() => setMode('view')}
              className="btn btn-ghost btn-sm"
            >
              <X size={14} /> Cancelar
            </button>
          )}
          {mode === 'drawing' && (
            <button
              type="button"
              onClick={() => {
                drawRef.current?.setMode('static')
                setMode('view')
                setFormOpen(true)
              }}
              className="btn btn-ghost btn-sm"
            >
              <X size={14} /> Cancelar zona
            </button>
          )}
        </div>
      </div>

      {/* Map + side panel */}
      <div className="grid gap-3 lg:grid-cols-3">
        {/* Map */}
        <div className="lg:col-span-2 overflow-hidden rounded-xl border border-(--color-line)">
          <div ref={containerRef} style={{ height: '420px' }} />
        </div>

        {/* Side panel: selected port details or empty state */}
        <div className="flex flex-col gap-3">
          {selectedPort ? (
            <div className="rounded-xl border border-(--color-line) bg-(--color-paper) p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ background: selectedPort.color }}
                  />
                  <p className="font-semibold truncate">{selectedPort.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPort(null)}
                  className="btn btn-ghost btn-sm shrink-0"
                >
                  <X size={13} />
                </button>
              </div>

              {selectedPort.code && (
                <p className="text-xs font-mono text-(--color-ink-soft)">
                  {selectedPort.code}
                </p>
              )}

              <div className="text-sm space-y-1 text-(--color-ink-soft)">
                {(selectedPort.city || selectedPort.country) && (
                  <p>
                    {[selectedPort.city, selectedPort.country]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                )}
                {selectedPort.address && <p>{selectedPort.address}</p>}
                {selectedPort.notes && (
                  <p className="italic text-xs">{selectedPort.notes}</p>
                )}
              </div>

              <div>
                <span
                  className={`badge text-xs ${selectedPort.is_available ? 'badge-pine' : ''}`}
                >
                  {selectedPort.is_available ? 'Disponible' : 'No disponible'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 pt-1 border-t border-(--color-line)">
                <button
                  type="button"
                  onClick={() => openEditForm(selectedPort)}
                  className="btn btn-ghost btn-sm"
                >
                  <Pencil size={13} /> Editar
                </button>
                <button
                  type="button"
                  onClick={() => handleToggle(selectedPort)}
                  className="btn btn-ghost btn-sm"
                >
                  {selectedPort.is_available ? (
                    <>
                      <ToggleRight size={14} className="text-(--color-pine)" />{' '}
                      Desactivar
                    </>
                  ) : (
                    <>
                      <ToggleLeft size={14} /> Activar
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteImpact(null)
                    setForceDeleteAck(false)
                    setConfirmDelete(selectedPort)
                  }}
                  className="btn btn-ghost btn-sm text-red-500"
                >
                  <Trash2 size={13} /> Eliminar
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-(--color-line) bg-(--color-surface) p-4 text-center text-sm text-(--color-ink-faint) flex flex-col items-center gap-2">
              <MapPin size={24} className="text-(--color-ink-faint)" />
              <span>
                Selecciona un puerto en el mapa para ver sus detalles.
              </span>
            </div>
          )}

          {/* Legend */}
          <div className="rounded-xl border border-(--color-line) p-3 space-y-1.5 text-xs text-(--color-ink-soft)">
            <p className="font-semibold text-(--color-ink)">Leyenda</p>
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 rounded-full border-2 border-white shadow"
                style={{ background: '#22c55e' }}
              />
              Disponible
            </div>
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 rounded-full border-2 border-white shadow opacity-50"
                style={{ background: '#94a3b8' }}
              />
              No disponible
            </div>
            <div className="flex items-center gap-2">
              <Pentagon size={12} />
              Área definida (polígono)
            </div>
          </div>
        </div>
      </div>

      {/* Create / Edit form modal */}
      <Modal
        open={formOpen}
        onClose={closeForm}
        title={formMode === 'create' ? 'Nuevo puerto' : 'Editar puerto'}
        size="lg"
      >
        <div className="space-y-4">
          {pendingLat !== null && pendingLng !== null ? (
            <div className="rounded-lg bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-soft) flex items-center gap-2">
              <MapPin size={12} />
              <span>
                Lat {pendingLat.toFixed(5)}, Lng {pendingLng.toFixed(5)}
              </span>
              {formMode === 'edit' && (
                <button
                  type="button"
                  onClick={() => {
                    closeForm()
                    setMode('placing')
                  }}
                  className="ml-auto text-(--color-copper) hover:underline text-xs"
                >
                  Reposicionar
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-700">
              Cierra este formulario y haz clic en el mapa para colocar el
              puerto.
            </div>
          )}

          <Field label="Nombre *">
            <input
              className="input"
              value={fName}
              onChange={(e) => setFName(e.target.value)}
              placeholder="Ej. Puerto de Iquique"
              required
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Código">
              <input
                className="input"
                value={fCode}
                onChange={(e) => setFCode(e.target.value)}
                placeholder="IQQ"
              />
            </Field>
            <Field label="País">
              <input
                className="input"
                value={fCountry}
                onChange={(e) => setFCountry(e.target.value)}
                placeholder="Chile"
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Ciudad">
              <input
                className="input"
                value={fCity}
                onChange={(e) => setFCity(e.target.value)}
                placeholder="Iquique"
              />
            </Field>
            <Field label="Dirección">
              <input
                className="input"
                value={fAddress}
                onChange={(e) => setFAddress(e.target.value)}
                placeholder="Av. Balmaceda 1000"
              />
            </Field>
          </div>

          <Field label="Notas">
            <textarea
              className="input resize-none"
              rows={2}
              value={fNotes}
              onChange={(e) => setFNotes(e.target.value)}
              placeholder="Observaciones adicionales…"
            />
          </Field>

          <Field label="Color en el mapa">
            <ColorPicker
              value={fColor}
              onChange={setFColor}
              colors={PRESET_COLORS}
            />
          </Field>

          <div className="flex items-center gap-2">
            <input
              id="fAvailable"
              type="checkbox"
              checked={fAvailable}
              onChange={(e) => setFAvailable(e.target.checked)}
              className="h-4 w-4 rounded border-(--color-line)"
            />
            <label htmlFor="fAvailable" className="text-sm cursor-pointer">
              Disponible
            </label>
          </div>

          <div className="flex items-center gap-2 border-t border-(--color-line) pt-3">
            <button
              type="button"
              onClick={startDrawingZone}
              className="btn btn-ghost btn-sm"
            >
              <Pentagon size={14} />
              {pendingArea ? 'Re-dibujar zona' : 'Dibujar zona (opcional)'}
            </button>
            {pendingArea && (
              <span className="text-xs text-(--color-pine) flex items-center gap-1">
                <Check size={12} /> Zona guardada
              </span>
            )}
            {pendingArea && (
              <button
                type="button"
                onClick={() => setPendingArea(null)}
                className="btn btn-ghost btn-sm text-xs text-red-500"
              >
                <X size={12} /> Quitar zona
              </button>
            )}
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || pendingLat === null}
              className="btn btn-copper flex-1"
            >
              {saving ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Check size={15} />
              )}
              {formMode === 'create' ? 'Crear puerto' : 'Guardar cambios'}
            </button>
            <button type="button" onClick={closeForm} className="btn btn-ghost">
              Cancelar
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete confirmation modal */}
      <Modal
        open={!!confirmDelete}
        onClose={closeDeleteConfirm}
        title="Eliminar puerto"
        size="sm"
      >
        {deleteImpact ? (
          <div className="space-y-4">
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-700">
              <strong>{confirmDelete?.name}</strong> está referenciado por{' '}
              {deleteImpact.shipments === 1
                ? '1 embarque'
                : `${deleteImpact.shipments} embarques`}{' '}
              y{' '}
              {deleteImpact.vehicles === 1
                ? '1 vehículo'
                : `${deleteImpact.vehicles} vehículos`}
              . Borrarlo los deja sin puerto asignado.
            </div>

            {confirmDelete?.is_available && (
              <button
                type="button"
                onClick={handleDisableInstead}
                disabled={saving}
                className="btn btn-copper btn-sm w-full"
              >
                <ToggleLeft size={14} /> Deshabilitar en su lugar
              </button>
            )}

            <div className="flex items-start gap-2 border-t border-(--color-line) pt-3">
              <input
                id="forceDeleteAck"
                type="checkbox"
                checked={forceDeleteAck}
                onChange={(e) => setForceDeleteAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-(--color-line)"
              />
              <label
                htmlFor="forceDeleteAck"
                className="text-xs text-(--color-ink-soft) cursor-pointer"
              >
                Entiendo el impacto y quiero eliminarlo de todas formas.
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleDelete(true)}
                disabled={saving || !forceDeleteAck}
                className="btn btn-sm flex-1"
                style={{ background: '#ef4444', color: 'white' }}
              >
                {saving ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Trash2 size={14} />
                )}
                Eliminar de todas formas
              </button>
              <button
                type="button"
                onClick={closeDeleteConfirm}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm">
              ¿Eliminar el puerto <strong>{confirmDelete?.name}</strong>? Esta
              acción no se puede deshacer.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleDelete()}
                disabled={saving}
                className="btn btn-sm flex-1"
                style={{ background: '#ef4444', color: 'white' }}
              >
                {saving ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Trash2 size={14} />
                )}
                Eliminar
              </button>
              <button
                type="button"
                onClick={closeDeleteConfirm}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
