import { ArrowRight } from 'lucide-react'

interface PasoItem {
  n: string
  tone: 'copper' | 'pine' | 'amber'
  titulo: string
  desc: string
  items: string[]
  ruta: string
}

interface ReglaItem {
  tag: string
  badgeClassName: string
  titulo: string
  texto: string
  code: string
}

const PASOS: PasoItem[] = [
  {
    n: '01',
    tone: 'copper',
    titulo: 'Se crea acá',
    desc: 'El directorio vive en Configuración porque es catálogo, no operación diaria.',
    items: [
      'Empresa: nombre, relación, categorías, ubicación y contacto.',
      'Encargados: una o varias personas por empresa.',
      'Visibilidad: privada (solo quien la creó) o compartida.',
    ],
    ruta: '/configuracion/contactos',
  },
  {
    n: '02',
    tone: 'pine',
    titulo: 'Se elige en la operación',
    desc: 'Nunca se escribe a mano el nombre del tercero: siempre se selecciona del directorio.',
    items: [
      'Gasto externo del vehículo: la empresa es obligatoria.',
      'Embarque: transportista / naviera.',
      'DUI: despachante interviniente.',
    ],
    ruta: 'vehicle_expenses · shipments · customs_declarations',
  },
  {
    n: '03',
    tone: 'amber',
    titulo: 'Vuelve como reporte',
    desc: 'Con la empresa referenciada, cada tercero acumula historia sin trabajo extra.',
    items: [
      'Cuánto se le pagó y en qué unidades.',
      'Cuántas DUI o embarques movió.',
      'Desde la ficha del contacto se llega a esos registros.',
    ],
    ruta: 'panel «Dónde aparece» de la ficha',
  },
]

const REGLAS: ReglaItem[] = [
  {
    tag: 'Permisos',
    badgeClassName: 'badge badge-copper',
    titulo: 'Solo admin y dueño',
    texto:
      'La política de lectura ya exige rol admin u owner. Un asesor no ve el directorio, así que el selector de empresa en gastos solo aparece para esos roles.',
    code: "get_my_role() in ('admin','owner')",
  },
  {
    tag: 'Visibilidad',
    badgeClassName: 'badge',
    titulo: 'Privada vs compartida',
    texto:
      'Compartida: la ven todos los admin/owner. Privada: solo quien la creó, incluso para editar y borrar. El filtro de la lista refleja exactamente esa regla.',
    code: "visibility = 'shared' or owner_id = auth.uid()",
  },
  {
    tag: 'Personas',
    badgeClassName: 'badge badge-pine',
    titulo: 'Heredan el acceso',
    texto:
      'Los encargados no tienen visibilidad propia: se accede a ellos si se accede a su empresa. Pueden vincularse a un usuario del sistema, o quedar como registro suelto.',
    code: 'can_access_contact_company(company_id)',
  },
  {
    tag: 'Borrado',
    badgeClassName: 'badge badge-rust',
    titulo: 'Qué se rompe al eliminar',
    texto:
      'Los encargados se borran en cascada. Las referencias en DUI, embarques y gastos quedan sin empresa asociada — el registro sobrevive, solo pierde el vínculo. No hay estado "desactivada" para una empresa: si todavía se referencia en algún lado, eliminar es la única acción, y esta es su consecuencia real.',
    code: 'on delete cascade · on delete set null',
  },
]

const TONE_CLASSES: Record<PasoItem['tone'], { bg: string; fg: string }> = {
  copper: { bg: 'bg-(--color-copper-soft)', fg: 'text-(--color-copper-ink)' },
  pine: { bg: 'bg-(--color-pine-soft)', fg: 'text-(--color-pine-ink)' },
  amber: {
    bg: 'bg-amber-50 dark:bg-amber-500/15',
    fg: 'text-(--color-amber-ink)',
  },
}

function PasoCard({ paso }: { paso: PasoItem }) {
  const tone = TONE_CLASSES[paso.tone]
  return (
    <div className="card p-4">
      <div className="mb-2.5 flex items-center gap-2">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] font-mono text-[11.5px] font-semibold ${tone.bg} ${tone.fg}`}
        >
          {paso.n}
        </span>
        <span className="text-[13.5px] font-semibold">{paso.titulo}</span>
      </div>
      <p className="mb-3 text-[12.5px] leading-relaxed text-(--color-ink-faint)">
        {paso.desc}
      </p>
      <div className="flex flex-col gap-1.5">
        {paso.items.map((item) => (
          <div
            key={item}
            className="flex items-start gap-2 text-xs text-(--color-ink-soft)"
          >
            <span className="mt-1.5 h-[5px] w-[5px] shrink-0 rounded-full bg-(--color-copper)" />
            <span>{item}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 border-t border-(--color-line) pt-2.5 font-mono text-[11px] text-(--color-ink-faint)">
        {paso.ruta}
      </div>
    </div>
  )
}

function ReglaCard({ regla }: { regla: ReglaItem }) {
  return (
    <div className="card p-4">
      <div className="mb-2 flex items-center gap-2">
        <span className={regla.badgeClassName}>{regla.tag}</span>
        <span className="text-[13px] font-semibold">{regla.titulo}</span>
      </div>
      <p className="text-[12.5px] leading-relaxed text-(--color-ink-faint)">
        {regla.texto}
      </p>
      <div className="mt-2.5 font-mono text-[11px] text-(--color-ink-faint)">
        {regla.code}
      </div>
    </div>
  )
}

export function ComoSeUsaTab() {
  return (
    <div className="space-y-5">
      <p className="max-w-[700px] text-[13px] text-(--color-ink-soft)">
        Los contactos no son una isla: se crean acá y se eligen en logística y
        en los gastos del vehículo. Este es el recorrido y las reglas que impone
        la base de datos.
      </p>

      <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-[minmax(0,1fr)_34px_minmax(0,1fr)_34px_minmax(0,1fr)] sm:gap-0">
        {PASOS.map((paso, i) => (
          <div key={paso.n} className="contents">
            {i > 0 && (
              <div className="flex items-center justify-center py-1 text-(--color-ink-faint) sm:py-0">
                <ArrowRight size={18} className="rotate-90 sm:rotate-0" />
              </div>
            )}
            <PasoCard paso={paso} />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-3.5">
        {REGLAS.map((regla) => (
          <ReglaCard key={regla.tag} regla={regla} />
        ))}
      </div>
    </div>
  )
}
