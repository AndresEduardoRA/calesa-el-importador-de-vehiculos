"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search, ChevronRight, Building2, Lock } from "lucide-react";
import { EmptyState } from "@/components/ui/ui";
import { normalizeSearch } from "@/lib/utils";
import { ContactCompanyModal } from "./contact-company-modal";
import type { ContactCategory } from "@/types/database";
import type { ContactCompanyWithCategories } from "@/app/(dashboard)/contactos/page";

const RELATION_LABEL: Record<string, string> = {
  intermediary: "Intermediario",
  company: "Empresa",
  both: "Ambos",
};

export function ContactsCompaniesView({
  companies,
  categories,
  canManage,
}: {
  companies: ContactCompanyWithCategories[];
  categories: ContactCategory[];
  canManage: boolean;
}) {
  const [query, setQuery] = useState("");
  const [relationFilter, setRelationFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  const q = normalizeSearch(query.trim());
  const filtered = useMemo(
    () =>
      companies.filter((c) => {
        if (relationFilter && c.relation !== relationFilter) return false;
        if (!q) return true;
        return (
          normalizeSearch(c.name).includes(q) ||
          normalizeSearch(c.city ?? "").includes(q) ||
          c.categories.some((cat) => normalizeSearch(cat.name).includes(q))
        );
      }),
    [companies, relationFilter, q],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-60 flex-1">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar empresa, ciudad o área…"
            className="input w-full pl-9 text-sm"
          />
        </div>
        <select
          value={relationFilter}
          onChange={(e) => setRelationFilter(e.target.value)}
          className="select w-auto text-sm"
        >
          <option value="">Todas las relaciones</option>
          <option value="intermediary">Intermediario</option>
          <option value="company">Empresa</option>
          <option value="both">Ambos</option>
        </select>
        {canManage && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="btn btn-copper btn-sm"
          >
            <Plus size={14} /> Nueva empresa
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Building2 size={32} />}
          title="Sin empresas"
          description={
            companies.length === 0
              ? "Registra tu primer contacto para empezar."
              : "Sin empresas que coincidan con la búsqueda."
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((c) => (
            <Link
              key={c.id}
              href={`/contactos/${c.id}`}
              className="card flex items-start gap-3 p-4 transition-colors hover:bg-(--color-surface-2)"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate font-semibold">{c.name}</span>
                  {c.visibility === "private" && (
                    <Lock size={12} className="shrink-0 text-(--color-ink-faint)" />
                  )}
                </div>
                <p className="mt-0.5 text-xs text-(--color-ink-faint)">
                  {[
                    c.relation ? RELATION_LABEL[c.relation] : null,
                    c.city,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </p>
                {c.categories.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {c.categories.map((cat) => (
                      <span key={cat.id} className="badge text-[10px]">
                        {cat.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <ChevronRight size={16} className="mt-1 shrink-0 text-(--color-ink-faint)" />
            </Link>
          ))}
        </div>
      )}

      {canManage && (
        <ContactCompanyModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          company={null}
          categories={categories}
        />
      )}
    </div>
  );
}
