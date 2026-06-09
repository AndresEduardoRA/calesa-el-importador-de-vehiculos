"use client";

import { useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { Field } from "@/components/ui";
import type { LeadPhone, LeadType, StateRow } from "@/types/database";
import type { DuplicateLeadInfo } from "@/app/(app)/leads/actions";
import { CountryDialCodeSelect, parseDialCode } from "./country-dial-code-select";
import type { CountryItem } from "./country-dial-code-select";

type AuxPhone = { id?: string; phone: string; label: string; key: string };

type LeadInitial = {
  full_name?: string;
  primary_phone?: string | null;
  type?: LeadType;
  address?: string | null;
  age?: number | null;
  notes?: string | null;
  city?: string | null;
  country?: string | null;
  gender?: string | null;
};

export function LeadForm({
  action,
  states,
  initial,
  initialPhones,
  initialPrimaryPhone,
  isCreator,
  mode,
}: {
  action: (
    fd: FormData,
  ) => Promise<
    | { error: string }
    | { duplicate: DuplicateLeadInfo }
    | { ok: boolean }
    | void
  >;
  states?: StateRow[];
  initial?: LeadInitial;
  initialPhones?: Pick<LeadPhone, "id" | "phone" | "label">[];
  initialPrimaryPhone?: string | null;
  isCreator?: boolean;
  mode: "create" | "edit";
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [duplicateCreator, setDuplicateCreator] = useState<
    DuplicateLeadInfo["creator"] | null
  >(null);
  const [typeError, setTypeError] = useState<string | null>(null);
  const [type, setType] = useState<LeadType>(initial?.type ?? "prospect");
  const [country, setCountry] = useState<CountryItem>(() => parseDialCode("").country);
  const [editCountry, setEditCountry] = useState<CountryItem>(() => parseDialCode(initialPrimaryPhone ?? "").country);
  const [editLocalPhone, setEditLocalPhone] = useState<string>(() => parseDialCode(initialPrimaryPhone ?? "").local);
  const [auxPhones, setAuxPhones] = useState<AuxPhone[]>(
    (initialPhones ?? []).map((p) => ({
      id: p.id,
      phone: p.phone,
      label: p.label ?? "",
      key: p.id,
    })),
  );

  const isClient = initial?.type === "client";

  function addPhone() {
    setAuxPhones((prev) => [
      ...prev,
      { phone: "", label: "", key: Math.random().toString(36).slice(2) },
    ]);
  }

  function removePhone(key: string) {
    setAuxPhones((prev) => prev.filter((p) => p.key !== key));
  }

  function updatePhone(key: string, field: "phone" | "label", value: string) {
    setAuxPhones((prev) =>
      prev.map((p) => (p.key === key ? { ...p, [field]: value } : p)),
    );
  }

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPhoneError(null);
    setDuplicateCreator(null);
    setTypeError(null);

    if (mode === "edit" && isClient && type === "prospect") {
      setTypeError("No puede revertir un cliente a prospecto.");
      return;
    }

    const fd = new FormData(e.currentTarget);
    fd.set("type", type);

    if (mode === "create") {
      const localPhone = ((fd.get("primary_phone_local") as string) ?? "").trim();
      fd.set("primary_phone", country.dialCode + localPhone);
      fd.delete("primary_phone_local");
    } else if (isCreator) {
      fd.set("primary_phone", editCountry.dialCode + editLocalPhone.trim());
    }

    fd.set(
      "phones_json",
      JSON.stringify(
        auxPhones
          .filter((p) => p.phone.trim())
          .map((p) => ({
            id: p.id,
            phone: p.phone.trim(),
            label: p.label.trim() || null,
          })),
      ),
    );

    setSaving(true);
    const res = await action(fd);
    setSaving(false);

    if (res && "duplicate" in res) {
      setPhoneError(res.duplicate.message);
      setDuplicateCreator(res.duplicate.creator);
    } else if (res && "error" in res && res.error) {
      setError(res.error);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Nombre completo *">
          <input
            name="full_name"
            required
            className="input"
            defaultValue={initial?.full_name ?? ""}
          />
        </Field>

        {mode === "create" && (
          <div>
            <Field label="Teléfono principal *">
              <div className="flex gap-2">
                <CountryDialCodeSelect
                  value={country.code}
                  onChange={setCountry}
                  className="w-40 shrink-0"
                />
                <input
                  name="primary_phone_local"
                  required
                  type="tel"
                  className="input flex-1"
                  placeholder="7xxxxxxx"
                />
              </div>
            </Field>

            {phoneError && (
              <div className="mt-1 space-y-0.5">
                <p className="text-sm text-(--color-rust)">{phoneError}</p>
                {duplicateCreator && (
                  <p className="text-xs text-(--color-ink-soft)">
                    {duplicateCreator.full_name}
                    {duplicateCreator.phone
                      ? ` · ${duplicateCreator.phone}`
                      : ""}
                    {duplicateCreator.email
                      ? ` · ${duplicateCreator.email}`
                      : ""}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {mode === "edit" && isCreator && (
          <div>
            <Field label="Teléfono principal">
              <div className="flex gap-2">
                <CountryDialCodeSelect
                  value={editCountry.code}
                  onChange={setEditCountry}
                  className="w-40 shrink-0"
                />
                <input
                  type="tel"
                  className="input flex-1"
                  value={editLocalPhone}
                  onChange={(e) => setEditLocalPhone(e.target.value)}
                  placeholder="71234567"
                />
              </div>
            </Field>

            {phoneError && (
              <div className="mt-1 space-y-0.5">
                <p className="text-sm text-(--color-rust)">{phoneError}</p>
                {duplicateCreator && (
                  <p className="text-xs text-(--color-ink-soft)">
                    {duplicateCreator.full_name}
                    {duplicateCreator.phone
                      ? ` · ${duplicateCreator.phone}`
                      : ""}
                    {duplicateCreator.email
                      ? ` · ${duplicateCreator.email}`
                      : ""}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div>
          <Field label="Tipo">
            <select
              name="type"
              className="select"
              value={type}
              onChange={(e) => setType(e.target.value as LeadType)}
              disabled={isClient}
            >
              <option value="prospect">Prospecto</option>
              <option value="client">Cliente</option>
            </select>
          </Field>

          {type === "client" && !isClient && (
            <p className="mt-1 text-xs text-(--color-ink-soft)">
              Una vez convertido a cliente, no puede revertirse a prospecto.
            </p>
          )}

          {typeError && (
            <p className="mt-1 text-sm text-(--color-rust)">{typeError}</p>
          )}
        </div>

        <Field label="Edad">
          <input
            name="age"
            type="number"
            className="input"
            defaultValue={initial?.age ?? ""}
          />
        </Field>

        <Field label="Dirección">
          <input
            name="address"
            className="input"
            defaultValue={initial?.address ?? ""}
          />
        </Field>

        <Field label="Ciudad">
          <input
            name="city"
            className="input"
            defaultValue={initial?.city ?? ""}
            placeholder="Santa Cruz, La Paz…"
          />
        </Field>

        <Field label="País">
          <input
            name="country"
            className="input"
            defaultValue={initial?.country ?? "Bolivia"}
          />
        </Field>

        <Field label="Género">
          <select name="gender" className="select" defaultValue={initial?.gender ?? ""}>
            <option value="">— Sin especificar —</option>
            <option value="female">Femenino</option>
            <option value="male">Masculino</option>
            <option value="other">Otro</option>
            <option value="unspecified">Prefiere no decir</option>
          </select>
        </Field>

        {mode === "create" && states && states.length > 0 && (
          <Field label="Estado inicial">
            <select name="current_state_id" className="select" defaultValue="">
              <option value="">— Ninguno —</option>
              {states
                .filter((st) => st.is_initial)
                .map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
            </select>
          </Field>
        )}
      </div>

      <Field label="Notas">
        <textarea
          name="notes"
          rows={3}
          className="textarea"
          defaultValue={initial?.notes ?? ""}
        />
      </Field>

      <div>
        <p className="label mb-2">Teléfonos adicionales</p>
        {auxPhones.length > 0 && (
          <div className="mb-3 space-y-2">
            {auxPhones.map((p) => (
              <div key={p.key} className="flex gap-2">
                <input
                  type="text"
                  className="input flex-1"
                  value={p.phone}
                  onChange={(e) => updatePhone(p.key, "phone", e.target.value)}
                  placeholder="+591 7xxxxxxx"
                />
                <input
                  type="text"
                  className="input w-32"
                  value={p.label}
                  onChange={(e) => updatePhone(p.key, "label", e.target.value)}
                  placeholder="Etiqueta"
                />
                <button
                  type="button"
                  onClick={() => removePhone(p.key)}
                  className="btn btn-ghost btn-sm"
                  aria-label="Eliminar teléfono"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={addPhone}
          className="btn btn-ghost btn-sm"
        >
          <Plus size={14} /> Agregar teléfono
        </button>
      </div>

      {error && <p className="text-sm text-(--color-rust)">{error}</p>}

      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn btn-copper">
          {saving && <Loader2 size={15} className="animate-spin" />}
          {mode === "create" ? "Crear lead" : "Guardar cambios"}
        </button>
      </div>
    </form>
  );
}
