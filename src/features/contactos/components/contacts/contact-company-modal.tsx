"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Field } from "@/components/ui/ui";
import {
  createContactCompany,
  updateContactCompany,
} from "@/features/contactos/actions";
import type { ContactCategory } from "@/types/database";
import type { ContactCompanyWithCategories } from "@/app/(dashboard)/contactos/page";

const RELATION_OPTIONS = [
  { value: "", label: "—" },
  { value: "intermediary", label: "Intermediario" },
  { value: "company", label: "Empresa" },
  { value: "both", label: "Ambos" },
];

export function ContactCompanyModal({
  open,
  onClose,
  company,
  categories,
}: {
  open: boolean;
  onClose: () => void;
  /** null = crear */
  company: ContactCompanyWithCategories | null;
  categories: ContactCategory[];
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<Set<string>>(
    () => new Set((company?.categories ?? []).map((c) => c.id)),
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
    const res = company
      ? await updateContactCompany(company.id, fd)
      : await createContactCompany(fd);
    setSaving(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(company ? "Empresa actualizada" : "Empresa creada");
    onClose();
    router.refresh();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={company ? "Editar empresa" : "Nueva empresa"}
      size="lg"
    >
      <form action={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre *">
            <input
              name="name"
              required
              defaultValue={company?.name}
              className="input"
            />
          </Field>
          <Field label="Relación">
            <select
              name="relation"
              defaultValue={company?.relation ?? ""}
              className="select"
            >
              {RELATION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ciudad">
            <input name="city" defaultValue={company?.city ?? ""} className="input" />
          </Field>
          <Field label="País">
            <input
              name="country"
              defaultValue={company?.country ?? "Bolivia"}
              className="input"
            />
          </Field>
          <Field label="Dirección">
            <input
              name="address"
              defaultValue={company?.address ?? ""}
              className="input"
            />
          </Field>
          <Field label="Teléfono">
            <input name="phone" defaultValue={company?.phone ?? ""} className="input" />
          </Field>
          <Field label="Email">
            <input
              name="email"
              type="email"
              defaultValue={company?.email ?? ""}
              className="input"
            />
          </Field>
          <Field label="Visibilidad">
            <select
              name="visibility"
              defaultValue={company?.visibility ?? "private"}
              className="select"
            >
              <option value="private">Privado (solo yo)</option>
              <option value="shared">Compartido (admin/owner)</option>
            </select>
          </Field>
        </div>

        <Field label="Notas">
          <textarea
            name="notes"
            defaultValue={company?.notes ?? ""}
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
