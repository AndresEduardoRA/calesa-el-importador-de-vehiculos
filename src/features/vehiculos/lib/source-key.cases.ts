/**
 * Tabla de casos de la clave de origen: es la ÚNICA fuente de verdad de lo que
 * `sourceKeyFromUrl` (TS) y `public.vehicle_source_key` (SQL) tienen que
 * contestar igual. La leen el test unitario, el test de paridad con el catálogo
 * congelado y la sonda de `pnpm gen:sql-snapshot`
 * (`test/sql-parity/source-key-probe.ts`). Sin imports a propósito: la sonda la
 * carga con `jiti`, fuera del alias `@/`.
 */
export interface SourceKeyCase {
  /** Lo que llega a la función (la `source_url` tal cual está guardada). */
  input: string | null
  /** La clave esperada, o `null` si la URL no identifica un listado. */
  key: string | null
  /** Por qué existe el caso. */
  note: string
}

export const SOURCE_KEY_CASES: readonly SourceKeyCase[] = [
  // ── Copart ────────────────────────────────────────────────────────────────
  {
    input: 'https://www.copart.com/lot/12345678',
    key: 'copart:12345678',
    note: 'forma canónica',
  },
  {
    input: 'http://copart.com/lot/12345678',
    key: 'copart:12345678',
    note: 'http y sin www',
  },
  {
    input: 'copart.com/lot/12345678',
    key: 'copart:12345678',
    note: 'sin esquema',
  },
  {
    input: 'HTTPS://WWW.COPART.COM/LOT/12345678/',
    key: 'copart:12345678',
    note: 'mayúsculas y barra final',
  },
  {
    input:
      'https://www.copart.com/lot/12345678/clean-title-honda-civic-2019?intcmp=x&lang=es#fotos',
    key: 'copart:12345678',
    note: 'slug, query y hash',
  },
  {
    input: 'https://www.copart.com/lot/12345678?intcmp=x',
    key: 'copart:12345678',
    note: 'query sin slug',
  },
  {
    input: 'https://m.copart.com/lot/12345678',
    key: 'copart:12345678',
    note: 'subdominio',
  },
  {
    input: 'https://www.copart.com:443/lot/12345678',
    key: 'copart:12345678',
    note: 'puerto explícito',
  },
  {
    input: ' \thttps://www.copart.com/lot/12345678\r\n',
    key: 'copart:12345678',
    note: 'espacios, tab y saltos en los bordes',
  },
  {
    input: 'https://www.copart.com/lot/123456',
    key: 'copart:123456',
    note: 'seis dígitos, el mínimo',
  },
  {
    input: 'https://www.copart.com/lot/123456789',
    key: 'copart:123456789',
    note: 'nueve dígitos, el máximo',
  },
  // ── IAAI ──────────────────────────────────────────────────────────────────
  {
    input: 'https://www.iaai.com/VehicleDetail/45862440~US',
    key: 'iaai:45862440',
    note: 'forma canónica con el sufijo ~US',
  },
  {
    input: 'http://iaai.com/vehicledetail/45862440~US?rd=1',
    key: 'iaai:45862440',
    note: 'http, sin www, minúsculas, sufijo y query',
  },
  {
    input: 'https://www.iaai.com/VehicleDetail/45862440',
    key: 'iaai:45862440',
    note: 'sin sufijo',
  },
  {
    input: 'https://www.iaai.com/VehicleDetail/45862440/',
    key: 'iaai:45862440',
    note: 'barra final',
  },
  {
    input: 'iaai.com/VehicleDetail/45862440~US#fotos',
    key: 'iaai:45862440',
    note: 'sin esquema y con hash',
  },
  {
    input: 'https://ca.iaai.com/VehicleDetail/45862440~CA',
    key: 'iaai:45862440',
    note: 'subdominio y otro sufijo de país',
  },
  // ── Lo que NO identifica un listado ───────────────────────────────────────
  { input: null, key: null, note: 'sin URL' },
  { input: '', key: null, note: 'vacío' },
  { input: '   ', key: null, note: 'solo espacios' },
  { input: 'hola', key: null, note: 'texto que no es una URL' },
  {
    input: 'https://www.copart.com/lotSearchResults?query=honda',
    key: null,
    note: 'búsqueda de Copart',
  },
  {
    input: 'https://www.copart.com/lot/12345',
    key: null,
    note: 'cinco dígitos: por debajo del mínimo',
  },
  {
    input: 'https://www.copart.com/lot/1234567890',
    key: null,
    note: 'diez dígitos: por encima del máximo',
  },
  {
    input: 'https://www.copart.com/lot/12345678abc',
    key: null,
    note: 'letras pegadas al número',
  },
  {
    input: 'https://www.copart.com/lot?lot=12345678',
    key: null,
    note: 'forma ?lot= (queda sin clave; el lote se busca por (platform, lot))',
  },
  {
    input: 'https://www.iaai.com/VehicleDetail/999',
    key: null,
    note: 'itemID de tres dígitos',
  },
  {
    input: 'https://www.iaai.com/lot/12345678',
    key: null,
    note: 'ruta de Copart en el host de IAAI',
  },
  {
    input: 'https://www.copart.com/VehicleDetail/45862440',
    key: null,
    note: 'ruta de IAAI en el host de Copart',
  },
  {
    input: 'https://www.manheim.com/lot/12345678',
    key: null,
    note: 'otra subasta',
  },
  {
    input: 'https://evilcopart.com/lot/12345678',
    key: null,
    note: 'dominio que solo termina en copart.com',
  },
  {
    input: 'https://copart.com.evil.com/lot/12345678',
    key: null,
    note: 'copart.com como subdominio de otro dominio',
  },
  {
    input: 'https://copart.com@evil.com/lot/12345678',
    key: null,
    note: 'copart.com como usuario de la URL',
  },
  {
    input: 'ftp://www.copart.com/lot/12345678',
    key: null,
    note: 'esquema que no es http(s)',
  },
]
