import { ArrowRight } from 'lucide-react'

interface PasoItem {
  n: string
  numBg: string
  numFg: string
  titulo: string
  desc: string
  items: string[]
  ruta: string
}

interface ReglaItem {
  tag: string
  bg: string
  fg: string
  titulo: string
  texto: string
  code: string
}

const PASOS: PasoItem[] = [
  {
    n: '01',
    numBg: 'rgba(70,95,255,.1)',
    numFg: '#3641f5',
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
    numBg: '#ecfdf3',
    numFg: '#027a48',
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
    numBg: '#fff6ed',
    numFg: '#c2410c',
    titulo: 'Vuelve como reporte',
    desc: 'Con la empresa referenciada, cada tercero acumula historia sin trabajo extra.',
    items: [
      'Cuánto se le pagó y en qué unidades.',
      'Cuántas DUI o embarques movió.',
      'Desde el detalle del contacto se llega a esos registros.',
    ],
    ruta: 'pestaña "Usado en" del contacto',
  },
]

const REGLAS: ReglaItem[] = [
  {
    tag: 'Permisos',
    bg: 'rgba(70,95,255,.1)',
    fg: '#3641f5',
    titulo: 'Solo admin y dueño',
    texto:
      'La política de lectura ya exige rol admin u owner. Un asesor no ve el directorio, así que el selector de empresa en gastos solo aparece para esos roles.',
    code: "get_my_role() in ('admin','owner')",
  },
  {
    tag: 'Visibilidad',
    bg: '#f2f4f7',
    fg: '#48526b',
    titulo: 'Privada vs compartida',
    texto:
      'Compartida: la ven todos los admin/owner. Privada: solo quien la creó, incluso para editar y borrar. El filtro de la lista refleja exactamente esa regla.',
    code: "visibility = 'shared' or owner_id = auth.uid()",
  },
  {
    tag: 'Personas',
    bg: '#ecfdf3',
    fg: '#027a48',
    titulo: 'Heredan el acceso',
    texto:
      'Los encargados no tienen visibilidad propia: se accede a ellos si se accede a su empresa. Pueden vincularse a un usuario del sistema, o quedar como registro suelto.',
    code: 'can_access_contact_company(company_id)',
  },
  {
    tag: 'Borrado',
    bg: '#fef3f2',
    fg: '#b42318',
    titulo: 'Qué se rompe al eliminar',
    texto:
      'Los encargados se borran en cascada. Las referencias en DUI, embarques y gastos quedan en null: el gasto sobrevive sin empresa, así que conviene desactivar antes que borrar.',
    code: 'on delete cascade · on delete set null',
  },
]

function PasoCard({ paso }: { paso: PasoItem }) {
  return (
    <div className="rounded-xl border border-(--color-line) bg-(--color-paper) p-4 shadow-sm">
      <div className="mb-2.5 flex items-center gap-2">
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] font-mono text-[11.5px] font-semibold"
          style={{ background: paso.numBg, color: paso.numFg }}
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
    <div className="rounded-xl border border-(--color-line) bg-(--color-paper) p-4">
      <div className="mb-2 flex items-center gap-2">
        <span
          className="rounded-[5px] px-2 py-0.5 text-[10.5px] font-semibold tracking-[0.08em] uppercase"
          style={{ background: regla.bg, color: regla.fg }}
        >
          {regla.tag}
        </span>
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
