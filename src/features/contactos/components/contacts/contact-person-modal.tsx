"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Field } from "@/components/ui/ui";
import {
  createContactPerson,
  updateContactPerson,
} from "@/features/contactos/actions";
import type { ContactCategory, Profile } from "@/types/database";
import type { ContactPersonWithCategories } from "@/app/(dashboard)/contactos/[id]/page";

const RELATION_OPTIONS = [
  { value: "", label: "—" },
  { value: "intermediary", label: "Intermediario" },
  { value: "company", label: "Empresa" },
  { value: "both", label: "Ambos" },
];

export function ContactPersonModal({
  open,
  onClose,
  companyId,
  person,
  categories,
  profiles,
}: {
  open: boolean;
  onClose: () => void;
  companyId: string;
  /** null = crear */
  person: ContactPersonWithCategories | null;
  categories: ContactCategory[];
  profiles: Pick<Profile, "id" | "full_name">[];
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<Set<string>>(
    () => new Set((person?.categories ?? []).map((c) => c.id)),
  );

  function toggleCategory(id: string) {
    setSelectedCategoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit(fd: FormData) {
    setSaving(true);
    for (const id of selectedCategoryIds) fd.append("category_ids", id);
    const res = person
      ? await updateContactPerson(person.id, companyId, fd)
      : await createContactPerson(companyId, fd);
    setSaving(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(person ? "Encargado actualizado" : "Encargado creado");
    onClose();
    router.refresh();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={person ? "Editar encargado" : "Nuevo encargado"}
      size="lg"
    >
      <form action={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre completo *">
            <input
              name="full_name"
              required
              defaultValue={person?.full_name}
              className="input"
            />
          </Field>
          <Field label="Puesto">
            <input
              name="position"
              defaultValue={person?.position ?? ""}
              className="input"
            />
          </Field>
          <Field label="Relación">
            <select
              name="relation"
              defaultValue={person?.relation ?? ""}
              className="select"
            >
              {RELATION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Teléfono">
            <input name="phone" defaultValue={person?.phone ?? ""} className="input" />
          </Field>
          <Field label="Email">
            <input
              name="email"
              type="email"
              defaultValue={person?.email ?? ""}
              className="input"
            />
          </Field>
          <Field label="Usuario del sistema" hint="Opcional: enlaza a un usuario con acceso al CRM.">
            <select
              name="profile_id"
              defaultValue={person?.profile_id ?? ""}
              className="select"
            >
              <option value="">Sin enlazar (solo registro)</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Notas">
          <textarea
            name="notes"
            defaultValue={person?.notes ?? ""}
            className="input min-h-20"
          />
        </Field>

        {categories.length > 0 && (
          <div>
            <p className="label mb-1.5">Áreas</p>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCategory(c.id)}
                  className={`badge border-transparent transition-colors ${
                    selectedCategoryIds.has(c.id)
                      ? "bg-(--color-copper)/15 text-(--color-copper)"
                      : "bg-(--color-surface-2) text-(--color-ink-faint)"
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-(--color-line) pt-3">
          <button type="button" onClick={onClose} className="btn btn-ghost btn-sm">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn btn-copper btn-sm">
            {saving && <Loader2 size={14} className="animate-spin" />} Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}
