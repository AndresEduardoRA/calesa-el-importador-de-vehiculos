import { Field } from "@/components/ui/ui";
import { deleteCategory, updateCategory } from "@/features/configuracion/actions/catalog-actions";
import { CatalogCategory } from "@/types/database";
import { ChevronRight, Loader2, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

export function CategoryCard({
  category,
  count,
  canManage,
}: {
  category: CatalogCategory;
  count: number;
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [sortOrder, setSortOrder] = useState(String(category.sort_order));
  const [isActive, setIsActive] = useState(category.is_active);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!name.trim()) return toast.error("El nombre es obligatorio.");
    setBusy(true);
    const res = await updateCategory(category.id, {
      name: name.trim(),
      sort_order: Number(sortOrder) || 0,
      is_active: isActive,
    });
    setBusy(false);
    if (res.error) return toast.error(res.error);
    toast.success("Categoría actualizada");
    setEditing(false);
    router.refresh();
  }

  async function remove() {
    if (!confirm(`¿Eliminar la categoría "${category.name}"?`)) return;
    setBusy(true);
    const res = await deleteCategory(category.id);
    setBusy(false);
    if (res.error) return toast.error(res.error);
    toast.success("Categoría eliminada");
    router.refresh();
  }

  return (
    <div className="card overflow-hidden">
      <Link
        href={`/catalogo-china/${category.id}`}
        className="flex items-center gap-3 p-4 transition-colors hover:bg-(--color-surface-2)"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-semibold">{category.name}</span>
            {!category.is_active && (
              <span className="badge badge-rust shrink-0 text-[11px]">
                Inactiva
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-(--color-ink-faint)">
            {count} {count === 1 ? "vehículo" : "vehículos"}
          </p>
        </div>
        <ChevronRight size={16} className="shrink-0 text-(--color-ink-faint)" />
      </Link>

      {canManage && (
        <div className="flex items-center gap-2 border-t border-(--color-line) px-4 py-2">
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="btn btn-ghost btn-sm"
          >
            <Pencil size={13} /> Editar
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className="btn btn-ghost btn-sm text-(--color-rust)"
          >
            <Trash2 size={13} />
          </button>
        </div>
      )}

      {canManage && editing && (
        <div className="grid gap-3 border-t border-(--color-line) bg-(--color-surface-2) p-4 sm:grid-cols-2">
          <Field label="Nombre">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input text-sm"
            />
          </Field>
          <Field label="Orden">
            <input
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="input tabular text-sm"
            />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Activa
          </label>
          <div className="sm:col-span-2">
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="btn btn-copper btn-sm"
            >
              {busy && <Loader2 size={14} className="animate-spin" />} Guardar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
