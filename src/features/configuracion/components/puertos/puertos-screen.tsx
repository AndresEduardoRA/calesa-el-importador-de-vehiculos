'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  Plus,
  Check,
  Loader2,
  Maximize2,
  MapPin,
  Pencil,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
  Anchor,
} from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { ColorPicker } from '@/components/ui/color-picker'
import { useUrlState } from '@/hooks/use-url-state'
import {
  createPort,
  updatePort,
  deletePort,
  togglePortAvailability,
} from '@/features/configuracion/actions/port-actions'
import { updatePortsDefaultCountry } from '@/features/configuracion/actions/settings-actions'
import { setPortsDefaultCountry } from '@/features/configuracion/actions/ports-default-actions'
import {
  resolveCountryGeography,
  fallbackCountryGeography,
} from '@/features/configuracion/lib/map-geography'
import {
  defaultActiveCountry,
  ensureActiveGroup,
  groupPortsByCountry,
  NO_COUNTRY_LABEL,
} from '@/features/configuracion/lib/ports-country'
import {
  nearestPort,
  type GeoPoint,
} from '@/features/configuracion/lib/geo-distance'
import {
  resolveCountryFromPoint,
  type ResolvedPointCountry,
} from '@/features/configuracion/lib/point-in-country'
import {
  listWorldCountries,
  loadWorldCountryFeatures,
  type WorldCountryOption,
} from '@/features/configuracion/lib/world-features'
import type { SearchResult } from '@/features/configuracion/lib/port-search'
import { CountryTabs } from '@/features/configuracion/components/puertos/country-tabs'
import { CountryPicker } from '@/features/configuracion/components/puertos/country-picker'
import {
  PoliticalMap,
  type NearestQuery,
} from '@/features/configuracion/components/puertos/political-map'
import { PortsTable } from '@/features/configuracion/components/puertos/ports-table'
import { MapLegend } from '@/features/configuracion/components/puertos/map-legend'
import { PortsSearchField } from '@/features/configuracion/components/puertos/ports-search-field'
import { NearestPortCard } from '@/features/configuracion/components/puertos/nearest-port-card'
import { DefaultCountryPanel } from '@/features/configuracion/components/puertos/default-country-panel'
import { ExpandMapModal } from '@/features/configuracion/components/puertos/expand-map-modal'
import type { Port } from '@/types/database'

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

export function PuertosScreen({
  userId,
  initialPorts,
  initialCountry,
  globalDefaultCountry,
  personalDefaultCountry,
  canSetGlobalDefault,
}: {
  userId: string
  initialPorts: Port[]
  initialCountry: string | null
  globalDefaultCountry: string | null
  personalDefaultCountry: string | null
  canSetGlobalDefault: boolean
}) {
  const [ports, setPorts] = useState<Port[]>(initialPorts)
  const [mode, setMode] = useState<'view' | 'placing'>('view')
  const [selectedPort, setSelectedPort] = useState<Port | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create')
  const [confirmDelete, setConfirmDelete] = useState<Port | null>(null)
  const [deleteImpact, setDeleteImpact] = useState<{
    operations: number
    transport: number
    partItems: number
    vehicles: number
    offeredIn: number
  } | null>(null)
  const [forceDeleteAck, setForceDeleteAck] = useState(false)
  const [saving, setSaving] = useState(false)

  const [pendingLat, setPendingLat] = useState<number | null>(null)
  const [pendingLng, setPendingLng] = useState<number | null>(null)

  const [fName, setFName] = useState('')
  const [fCode, setFCode] = useState('')
  const [fCountry, setFCountry] = useState('')
  const [fCity, setFCity] = useState('')
  const [fAddress, setFAddress] = useState('')
  const [fNotes, setFNotes] = useState('')
  const [fColor, setFColor] = useState(PRESET_COLORS[0]!)
  const [fAvailable, setFAvailable] = useState(true)

  const [nearestQuery, setNearestQuery] = useState<NearestQuery | null>(null)
  const [searchHint, setSearchHint] = useState('')
  const [textFilter, setTextFilter] = useState('')

  const [globalDefault, setGlobalDefault] = useState(globalDefaultCountry)
  const [personalDefault, setPersonalDefault] = useState(personalDefaultCountry)

  const [expandOpen, setExpandOpen] = useState(false)

  const rawGroups = useMemo(() => groupPortsByCountry(ports), [ports])
  const [urlCountry, setUrlCountry] = useUrlState('pais', {
    history: 'replace',
  })
  // Con `ports` vacía no hay `rawGroups`, así que `defaultActiveCountry` no
  // tiene de dónde elegir y devuelve `null` — sin un país activo el mapa no
  // tiene bbox que encuadrar (ver `usePoliticalMapDressing`) y nunca se
  // muestra, que es la causa exacta de que hoy sea imposible cargar el
  // primer puerto. `fallbackCountryGeography()` cubre ese hueco con un país
  // curado — nunca `null` — para que el mapa siempre tenga dónde centrarse,
  // incluso antes de que exista un solo registro.
  const active: string =
    urlCountry ??
    initialCountry ??
    defaultActiveCountry(rawGroups) ??
    fallbackCountryGeography().label
  // `active` puede ser un país recién elegido en `CountryPicker` que
  // todavía no tiene ningún puerto — `ensureActiveGroup` le arma una
  // pestaña vacía en vez de dejarlo sin ninguna (la tabla vacía no puede
  // volver a esconder la navegación).
  const groups = useMemo(
    () => ensureActiveGroup(rawGroups, active),
    [rawGroups, active],
  )
  const activeGroup = groups.find((g) => g.country === active) ?? null
  const activePorts = activeGroup?.ports ?? []
  const countryGeo = resolveCountryGeography(active)

  const [worldCountries, setWorldCountries] = useState<WorldCountryOption[]>([])
  useEffect(() => {
    let cancelled = false
    listWorldCountries()
      .then((options) => {
        if (!cancelled) {
          setWorldCountries(options)
        }
      })
      .catch(() => {
        // El selector es una comodidad — si `world.topo.json` no carga (sin
        // red, 404), la pantalla sigue funcionando igual sobre los países
        // que ya tienen puertos, sólo sin la opción de navegar a uno nuevo.
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Evita que la resolución async del punto (point-in-polygon contra
  // `world.topo.json`) pise un país que el usuario ya escribió a mano en el
  // campo País mientras esa resolución todavía estaba en vuelo.
  const fCountryDirtyRef = useRef(false)

  const filteredPorts = textFilter
    ? activePorts.filter((p) =>
        `${p.name} ${p.code ?? ''} ${p.city ?? ''} ${p.country ?? ''}`
          .toLowerCase()
          .includes(textFilter.toLowerCase()),
      )
    : activePorts

  function switchCountry(country: string) {
    setSelectedPort(null)
    void setUrlCountry(country)
  }

  /** cc ('US'/'CL'/...) → el string crudo de `ports.country` que de verdad
   * usa alguna pestaña — nunca el `label` canónico a secas, porque
   * `ports.country` es texto libre y podría no coincidir letra por letra.
   * Se busca en `rawGroups` (países con puertos de verdad), no en `groups`
   * (que puede traer una pestaña vacía sintética para el país activo). */
  function rawCountryForCc(cc: string): string | null {
    return (
      rawGroups.find((g) => resolveCountryGeography(g.country)?.cc === cc)
        ?.country ?? null
    )
  }

  /** Resuelve el país del punto recién colocado por point-in-polygon y
   * completa el campo — salvo que el usuario ya haya escrito algo a mano
   * mientras la resolución estaba en vuelo (`fCountryDirtyRef`). */
  function applyResolvedCountry(lat: number, lng: number) {
    void loadWorldCountryFeatures().then((features) => {
      if (fCountryDirtyRef.current) {
        return
      }
      const resolved = resolveCountryFromPoint(lat, lng, features)
      setFCountry(resolved?.label ?? '')
    })
  }

  function openCreateForm(at?: GeoPoint) {
    setFormMode('create')
    setSelectedPort(null)
    setPendingLat(at?.lat ?? null)
    setPendingLng(at?.lng ?? null)
    setFName('')
    setFCode('')
    fCountryDirtyRef.current = false
    // El país del alta lo gobierna el punto (point-in-polygon), no se
    // tipea: si ya se conoce el punto (coordenadas del buscador, "crear
    // aquí" del más cercano), se resuelve de una — si no, arranca en la
    // pestaña activa como mejor estimación hasta que el clic en el mapa
    // (`onPlacePoint`, más abajo) lo confirme. El campo queda editable
    // igual: es el escape para un punto que no resuelve (mar, país sin
    // geometría) o para corregir a mano.
    setFCountry(at ? '' : active && active !== NO_COUNTRY_LABEL ? active : '')
    setFCity('')
    setFAddress('')
    setFNotes('')
    setFColor(PRESET_COLORS[0]!)
    setFAvailable(true)
    setMode(at ? 'view' : 'placing')
    setFormOpen(!!at)
    if (at) {
      applyResolvedCountry(at.lat, at.lng)
    }
  }

  function openEditForm(port: Port) {
    setFormMode('edit')
    setSelectedPort(port)
    setPendingLat(port.latitude)
    setPendingLng(port.longitude)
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

  function closeForm() {
    setFormOpen(false)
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

    let savedPort: Port
    if (formMode === 'create') {
      savedPort = {
        ...payload,
        area: null,
        id: crypto.randomUUID(),
        created_by: userId,
        updated_by: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      setPorts((prev) => [...prev, savedPort])
    } else {
      setPorts((prev) =>
        prev.map((p) =>
          p.id === selectedPort!.id
            ? { ...p, ...payload, updated_by: userId }
            : p,
        ),
      )
      savedPort = { ...selectedPort!, ...payload, updated_by: userId }
    }

    closeForm()
    setSelectedPort(savedPort)
    // Mismo agrupamiento que `groupPortsByCountry`: un país en blanco cae en
    // `NO_COUNTRY_LABEL`, no se queda sin pestaña a la que saltar.
    const savedCountry = savedPort.country?.trim() || NO_COUNTRY_LABEL
    if (savedCountry !== active) {
      switchCountry(savedCountry)
    }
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
      setDeleteImpact({
        operations: res.operations,
        transport: res.transport,
        partItems: res.partItems,
        vehicles: res.vehicles,
        offeredIn: res.offeredIn,
      })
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

  /** `PoliticalMap` ya resolvió el punto contra `world.topo.json` (tiene el
   * fetch de features a mano por su propio dibujo) — acá sólo se aplica,
   * respetando el mismo guard que `applyResolvedCountry`. */
  function handlePointCountryResolved(resolved: ResolvedPointCountry | null) {
    if (fCountryDirtyRef.current) {
      return
    }
    setFCountry(resolved?.label ?? '')
  }

  // Clic en el mapa (modo "view"): calcula el más cercano — global, no
  // acotado al país activo (decisión 3). No cambia de pestaña sola: el
  // panel ofrece el botón para eso (a diferencia de la búsqueda, que sí
  // salta sola — ver `handleSearchResult`).
  function handleMapClick(lat: number, lng: number) {
    const point = { lat, lng }
    setNearestQuery({ point, near: nearestPort(point, ports) })
  }

  function handleSearchResult(result: SearchResult) {
    switch (result.kind) {
      case 'empty': {
        setNearestQuery(null)
        setSearchHint('')
        setTextFilter('')
        return
      }
      case 'coordinates': {
        setNearestQuery({ point: result.point, near: result.near })
        setSearchHint(result.hint)
        setTextFilter('')
        if (result.near && result.near.port.country !== active) {
          switchCountry(result.near.port.country!)
        }
        return
      }
      case 'city': {
        setNearestQuery({ point: result.point, near: result.near })
        setSearchHint(result.hint)
        setTextFilter('')
        const target = result.near?.port.country ?? rawCountryForCc(result.cc)
        if (target && target !== active) {
          switchCountry(target)
        }
        return
      }
      case 'country': {
        setNearestQuery(null)
        setSearchHint(result.hint)
        setTextFilter('')
        const target = rawCountryForCc(result.cc)
        if (target && target !== active) {
          switchCountry(target)
        }
        return
      }
      case 'port': {
        setNearestQuery(null)
        setSearchHint(result.hint)
        setTextFilter('')
        setSelectedPort(result.port)
        if (result.port.country && result.port.country !== active) {
          switchCountry(result.port.country)
        }
        return
      }
      case 'text': {
        setNearestQuery(null)
        setTextFilter(result.query)
        const matches = activePorts.some((p) =>
          `${p.name} ${p.code ?? ''} ${p.city ?? ''} ${p.country ?? ''}`
            .toLowerCase()
            .includes(result.query.toLowerCase()),
        )
        setSearchHint(matches ? '' : 'Sin coincidencias')
        return
      }
    }
  }

  return (
    <div className="space-y-4">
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
          {mode !== 'placing' && (
            <>
              {rawGroups.length > 0 && (
                <button
                  type="button"
                  onClick={() => setExpandOpen(true)}
                  className="btn btn-ghost btn-sm min-h-11 md:min-h-0"
                >
                  <Maximize2 size={14} /> Ampliar mapa
                </button>
              )}
              <button
                type="button"
                onClick={() => openCreateForm()}
                className="btn btn-copper btn-sm min-h-11 md:min-h-0"
              >
                <Plus size={14} /> Nuevo puerto
              </button>
            </>
          )}
          {mode === 'placing' && (
            <button
              type="button"
              onClick={() => setMode('view')}
              className="btn btn-ghost btn-sm min-h-11 md:min-h-0"
            >
              <X size={14} /> Cancelar
            </button>
          )}
        </div>
      </div>

      {rawGroups.length === 0 && (
        <div className="rounded-xl border border-dashed border-(--color-line-strong) bg-(--color-surface) px-4 py-3 text-sm text-(--color-ink-faint) flex items-center gap-2">
          <MapPin size={16} className="shrink-0 text-(--color-ink-faint)" />
          <span>
            Todavía no hay puertos cargados. Hacé clic en el mapa o pegá una
            coordenada en el buscador para crear el primero.
          </span>
        </div>
      )}

      {/* El panel de país predeterminado opera sobre países que ya
          tienen puertos — antes del primero no hay nada que fijar. */}
      {rawGroups.length > 0 && (
        <DefaultCountryPanel
          activeCountry={active}
          globalDefaultCountry={globalDefault}
          personalDefaultCountry={personalDefault}
          canSetGlobalDefault={canSetGlobalDefault}
          onSetGlobal={async (country) => {
            const res = await updatePortsDefaultCountry(country)
            if (res.error) {
              toast.error(res.error)
              return
            }
            setGlobalDefault(country)
            toast.success(`País global fijado en ${country}`)
          }}
          onSetPersonal={async (country) => {
            await setPortsDefaultCountry(country)
            setPersonalDefault(country)
            toast.success(
              country
                ? `Preferencia personal fijada en ${country}`
                : 'Preferencia personal eliminada',
            )
          }}
        />
      )}

      <PortsSearchField
        ports={ports}
        onResult={handleSearchResult}
        hint={searchHint}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <CountryTabs groups={groups} active={active} onChange={switchCountry} />
        <CountryPicker options={worldCountries} onPick={switchCountry} />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <PoliticalMap
            countryGeo={countryGeo}
            ports={activePorts}
            selectedPortId={selectedPort?.id ?? null}
            onSelectPort={(port) => {
              setNearestQuery(null)
              setSelectedPort(port)
            }}
            mode={mode}
            onPlacePoint={(lat, lng) => {
              fCountryDirtyRef.current = false
              setPendingLat(lat)
              setPendingLng(lng)
              setMode('view')
              setFormOpen(true)
            }}
            onPointCountryResolved={handlePointCountryResolved}
            pendingLat={pendingLat}
            pendingLng={pendingLng}
            onMapClick={handleMapClick}
            nearestQuery={nearestQuery}
          />
        </div>

        <div className="flex flex-col gap-3">
          {nearestQuery && (
            <NearestPortCard
              nearestQuery={nearestQuery}
              activeCountry={active}
              onSwitchCountry={switchCountry}
              onSelectPort={(port) => {
                setNearestQuery(null)
                setSelectedPort(port)
              }}
              onCreateHere={(point) => openCreateForm(point)}
            />
          )}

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
                  className="btn btn-ghost btn-sm min-h-11 min-w-11 md:min-h-0 md:min-w-0 shrink-0"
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
                  className="btn btn-ghost btn-sm min-h-11 md:min-h-0"
                >
                  <Pencil size={13} /> Editar
                </button>
                <button
                  type="button"
                  onClick={() => handleToggle(selectedPort)}
                  className="btn btn-ghost btn-sm min-h-11 md:min-h-0"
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
                  className="btn btn-ghost btn-sm min-h-11 md:min-h-0 text-(--color-rust-ink)"
                >
                  <Trash2 size={13} /> Eliminar
                </button>
              </div>
            </div>
          ) : (
            !nearestQuery && (
              <div className="rounded-xl border border-(--color-line) bg-(--color-surface) p-4 text-center text-sm text-(--color-ink-faint) flex flex-col items-center gap-2">
                <MapPin size={24} className="text-(--color-ink-faint)" />
                <span>
                  {ports.length === 0
                    ? 'Todavía no hay puertos. Hacé clic en el mapa para crear el primero.'
                    : 'Selecciona un puerto en el mapa o en la tabla.'}
                </span>
              </div>
            )
          )}

          <MapLegend />
        </div>
      </div>

      <PortsTable
        country={active}
        ports={filteredPorts}
        selectedPortId={selectedPort?.id ?? null}
        onSelectPort={(port) => {
          setNearestQuery(null)
          setSelectedPort(port)
        }}
        onEditPort={openEditForm}
        onToggleAvailability={handleToggle}
        onDeletePort={(port) => {
          setDeleteImpact(null)
          setForceDeleteAck(false)
          setConfirmDelete(port)
        }}
      />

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
            <div className="rounded-lg border border-(--color-amber-ink)/40 bg-amber-50 px-3 py-2 text-xs text-(--color-amber-ink) dark:bg-amber-500/15">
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
            <Field
              label="País"
              hint="Se completa solo al hacer clic en el mapa — editable si no resuelve"
            >
              <input
                className="input"
                value={fCountry}
                onChange={(e) => {
                  setFCountry(e.target.value)
                  fCountryDirtyRef.current = true
                }}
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

          {formMode === 'edit' && (
            <p className="text-xs text-(--color-ink-faint) border-t border-(--color-line) pt-3">
              El área del puerto se dibuja desde{' '}
              <button
                type="button"
                onClick={() => {
                  closeForm()
                  setExpandOpen(true)
                }}
                className="text-(--color-copper) hover:underline"
              >
                Ampliar mapa
              </button>
              .
            </p>
          )}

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
            <div className="rounded-lg border border-(--color-amber-ink)/40 bg-amber-50 px-3 py-2 text-sm text-(--color-amber-ink) dark:bg-amber-500/15">
              <strong>{confirmDelete?.name}</strong> está referenciado por{' '}
              {deleteImpact.operations === 1
                ? '1 operación logística'
                : `${deleteImpact.operations} operaciones logísticas`}
              {deleteImpact.transport > 0 && (
                <>
                  ,{' '}
                  {deleteImpact.transport === 1
                    ? '1 ficha de transporte'
                    : `${deleteImpact.transport} fichas de transporte`}
                </>
              )}
              {deleteImpact.partItems > 0 && (
                <>
                  ,{' '}
                  {deleteImpact.partItems === 1
                    ? '1 repuesto'
                    : `${deleteImpact.partItems} repuestos`}
                </>
              )}{' '}
              y{' '}
              {deleteImpact.vehicles === 1
                ? '1 vehículo'
                : `${deleteImpact.vehicles} vehículos`}
              . Borrarlo los deja sin puerto asignado.
              {deleteImpact.offeredIn > 0 && (
                <p className="m-0 mt-2">
                  Se ofrece en{' '}
                  {deleteImpact.offeredIn === 1
                    ? '1 flujo'
                    : `${deleteImpact.offeredIn} flujos`}
                  : al borrarlo sale de esa oferta, y si era el único de una
                  lista, ese selector vuelve a ofrecer todos los puertos.
                </p>
              )}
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

      <ExpandMapModal
        open={expandOpen}
        onClose={() => setExpandOpen(false)}
        countryGeo={countryGeo}
        activeCountry={active}
        ports={activePorts}
        initialSelectedPortId={
          selectedPort && selectedPort.country === active
            ? selectedPort.id
            : null
        }
        onPortUpdated={(port) => {
          setPorts((prev) => prev.map((p) => (p.id === port.id ? port : p)))
          setSelectedPort((prev) => (prev?.id === port.id ? port : prev))
        }}
      />
    </div>
  )
}
