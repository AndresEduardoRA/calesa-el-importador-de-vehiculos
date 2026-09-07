import type { ChainGroup } from '../../lib/chain-groups'

const NOTE_CLASS: Record<ChainGroup['notes'][number]['tone'], string> = {
  // `-ink` y no el hue base: como TEXTO, `--color-rust` no llega a 4.5:1 sobre
  // fondo oscuro. El hue base sigue mandando en el punto de color de al lado.
  critical: 'text-(--color-rust-ink)',
  // No hay variante ámbar de `.badge`, y `--color-amber` mide 2.31:1 sobre
  // `--color-surface`. `--viz-status-warn` es el token que ya resuelve eso en
  // el panel.
  warn: 'text-(--viz-status-warn)',
}

/**
 * Encabezado de grupo: punto + nombre de fase + `N veh.` + notas.
 *
 * Es lo que reemplaza al `FolderGrid` en su uso «vehículos por fase» (§A.4):
 * la misma información —fase y conteo— pero con las filas ya desplegadas, sin
 * un clic de por medio.
 *
 * **El conteo es el TOTAL de la fase, no el de la página.** Mostrar cuántas
 * filas se dibujaron con el total escondido es el conteo truncado en silencio
 * que el tablero ya evita a propósito; cuando la página trae menos, se dice
 * («3 de 24»).
 *
 * Las notas llevan texto además de color: el color nunca es la única señal,
 * misma regla que las cuatro primitivas del panel.
 */
export function ChainGroupHeader({ group }: { group: ChainGroup }) {
  const shown = group.rows.length
  return (
    <tr className="border-b border-(--color-line) bg-(--color-paper-soft)">
      <th colSpan={5} scope="colgroup" className="px-4 py-2.5 text-left">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{
              background: group.color ?? 'var(--color-ink-faint)',
            }}
          />
          <span className="text-[12.5px] font-semibold text-(--color-ink)">
            {group.name}
          </span>
          <span className="tabular text-[11.5px] font-normal text-(--color-ink-faint)">
            {shown < group.total
              ? `${shown} de ${group.total} veh.`
              : `${group.total} veh.`}
          </span>
          <span className="flex-1" />
          {group.notes.map((note) => (
            <span
              key={note.label}
              className={`text-[11.5px] font-medium ${NOTE_CLASS[note.tone]}`}
            >
              {note.label}
            </span>
          ))}
        </div>
      </th>
    </tr>
  )
}
