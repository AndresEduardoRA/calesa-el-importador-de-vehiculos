"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Trash2, Plus, Lock, Users } from "lucide-react";
import { Card, PageHeader, EmptyState } from "@/components/ui/ui";
import { deleteContactCompany, deleteContactPerson } from "@/features/contactos/actions";
import { ContactCompanyModal } from "./contact-company-modal";
import { ContactPersonModal } from "./contact-person-modal";
import type { ContactCategory, ContactCompany, Profile } from "@/types/database";
import type { ContactPersonWithCategories } from "@/app/(dashboard)/contactos/[id]/page";

const RELATION_LABEL: Record<string, string> = {
  intermediary: "Intermediario",
  company: "Empresa",
  // both: "Ambos",
};

export function ContactCompanyDetail({
  company,
  companyCategories,
  people,
  categories,
  profiles,
  canManage,
}: {
  company: ContactCompany;
  companyCategories: { id: string; name: string }[];
  people: ContactPersonWithCategories[];
  categories: ContactCategory[];
  profiles: Pick<Profile, "id" | "full_name">[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [editingCompany, setEditingCompany] = useState(false);
  const [personModal, setPersonModal] = useState<{
    open: boolean;
    person: ContactPersonWithCategories | null;
  }>({ open: false, person: null });
  const [busy, setBusy] = useState(false);

  async function removeCompany() {
    if (!confirm(`¿Eliminar la empresa "${company.name}"? Se eliminarán también sus encargados.`))
      return;
    setBusy(true);
    const res = await deleteContactCompany(company.id);
    setBusy(false);
    if (res.error) return toast.error(res.error);
    toast.success("Empresa eliminada");
    router.push("/contactos");
  }

  async function removePerson(personId: string, name: string) {
    if (!confirm(`¿Eliminar a "${name}"?`)) return;
    setBusy(true);
    const res = await deleteContactPerson(personId, company.id);
    setBusy(false);
    if (res.error) return toast.error(res.error);
    toast.success("Encargado eliminado");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Empresa"
        title={company.name}
        subtitle={
          [
            company.relation ? RELATION_LABEL[company.relation] : null,
            [company.city, company.country].filter(Boolean).join(", "),
          ]
            .filter(Boolean)
            .join(" · ") || undefined
        }
        action={
          canManage && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingCompany(true)}
                className="btn btn-ghost btn-sm"
              >
                <Pencil size={14} /> Editar
              </button>
              <button
                type="button"
                onClick={removeCompany}
                disabled={busy}
                className="btn btn-ghost btn-sm text-(--color-rust)"
              >
                <Trash2 size={14} /> Eliminar
              </button>
            </div>
          )
        }
      />

      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          {company.visibility === "private" && (
            <span className="badge flex items-center gap-1 text-[11px]">
              <Lock size={11} /> Privado
            </span>
          )}
          {companyCategories.map((c) => (
            <span key={c.id} className="badge text-[11px]">
              {c.name}
            </span>
          ))}
        </div>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <p>
            <span className="text-(--color-ink-faint)">Dirección: </span>
            {company.address ?? "—"}
          </p>
          <p>
            <span className="text-(--color-ink-faint)">Teléfono: </span>
            {company.phone ?? "—"}
          </p>
          <p>
            <span className="text-(--color-ink-faint)">Email: </span>
            {company.email ?? "—"}
          </p>
        </div>
        {company.notes && (
          <p className="mt-3 border-t border-(--color-line) pt-3 text-sm text-(--color-ink-soft)">
            {company.notes}
          </p>
        )}
      </Card>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">Encargados</h3>
          {canManage && (
            <button
              type="button"
              onClick={() => setPersonModal({ open: true, person: null })}
              className="btn btn-ghost btn-sm"
            >
              <Plus size={14} /> Nuevo encargado
            </button>
          )}
        </div>

        {people.length === 0 ? (
          <EmptyState icon={<Users size={28} />} title="Sin encargados registrados" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {people.map((p) => (
              <Card key={p.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{p.full_name}</p>
                    <p className="text-xs text-(--color-ink-faint)">
                      {[p.position, p.relation ? RELATION_LABEL[p.relation] : null]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => setPersonModal({ open: true, person: p })}
                        className="btn btn-icon btn-sm"
                        title="Editar"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removePerson(p.id, p.full_name)}
                        disabled={busy}
                        className="btn btn-icon btn-sm text-(--color-rust)"
                        title="Eliminar"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>
                <div className="mt-2 space-y-0.5 text-xs text-(--color-ink-soft)">
                  {p.phone && <p>Tel: {p.phone}</p>}
                  {p.email && <p>Email: {p.email}</p>}
                  {p.profile_name && <p>Usuario del sistema: {p.profile_name}</p>}
                </div>
                {p.categories.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {p.categories.map((c) => (
                      <span key={c.id} className="badge text-[10px]">
                        {c.name}
                      </span>
                    ))}
                  </div>
                )}
                {p.notes && (
                  <p className="mt-2 border-t border-(--color-line) pt-2 text-xs text-(--color-ink-soft)">
                    {p.notes}
                  </p>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      {canManage && (
        <>
          <ContactCompanyModal
            open={editingCompany}
            onClose={() => setEditingCompany(false)}
            company={{ ...company, categories: companyCategories }}
            categories={categories}
          />
          <ContactPersonModal
            open={personModal.open}
            onClose={() => setPersonModal({ open: false, person: null })}
            companyId={company.id}
            person={personModal.person}
            categories={categories}
            profiles={profiles}
          />
        </>
      )}
    </div>
  );
}
