"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2, Search } from "lucide-react";
import { Field } from "@/components/ui/ui";
import { createCategory } from "@/features/configuracion/actions/catalog-actions";
import type { CatalogCategory, CatalogVehicle } from "@/types/database";
import { CategoryCard } from "./categories-card";

export function CatalogCategories({
  categories,
  vehicles,
  canManage,
}: {
  categories: CatalogCategory[];
  vehicles: Pick<CatalogVehicle, "category_id">[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);

  const countByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of vehicles)
      map.set(v.category_id, (map.get(v.category_id) ?? 0) + 1);
    return map;
  }, [vehicles]);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      q
        ? categories.filter((c) => c.name.toLowerCase().includes(q))
        : categories,
    [categories, q],
  );

  async function addCategory() {
    if (!newName.trim()) return toast.error("El nombre es obligatorio.");
    setBusy(true);
    const res = await createCategory({
      name: newName.trim(),
      sort_order: categories.length,
    });
    setBusy(false);
    if (res.error) return toast.error(res.error);
    toast.success("Categoría creada");
    setNewName("");
    setAdding(false);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      {/* Buscador + acciones */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-60 flex-1">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar categoría…"
            className="input w-full pl-9 text-sm"
          />
        </div>
        <Link href="/catalogo-china/items" className="btn btn-ghost btn-sm">
          Ver todos los ítems
        </Link>
        {canManage && (
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="btn btn-ghost btn-sm"
          >
            <Plus size={14} /> Nueva categoría
          </button>
        )}
      </div>

      {canManage && adding && (
        <div className="flex items-end gap-2 rounded border border-(--color-line) bg-(--color-surface-2) p-4">
          <Field label="Nombre de la categoría">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="input text-sm"
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && addCategory()}
            />
          </Field>
          <button
            type="button"
            onClick={addCategory}
            disabled={busy}
            className="btn btn-copper btn-sm"
          >
            {busy && <Loader2 size={14} className="animate-spin" />} Crear
          </button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((c) => (
          <CategoryCard
            key={c.id}
            category={c}
            count={countByCategory.get(c.id) ?? 0}
            canManage={canManage}
          />
        ))}
      </div>

      {filtered.length === 0 && (
        <p className="text-sm text-(--color-ink-faint)">
          {categories.length === 0
            ? "Aún no hay categorías en el catálogo."
            : "Sin categorías que coincidan con la búsqueda."}
        </p>
      )}
    </div>
  );
}

