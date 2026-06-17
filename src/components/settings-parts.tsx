"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Check, Plus, Trash2, ArrowRight } from "lucide-react";
import { Field } from "@/components/ui";
import { contrastText } from "@/lib/utils";
import type { AppSettings } from "@/types/database";

type ActionResult = { ok?: boolean; error?: string };

/* ---------------- Settings form ---------------- */

const GROUPS: { title: string; fields: { key: keyof AppSettings; label: string; step?: string }[] }[] = [
  {
    title: "Tipo de cambio y cargos base",
    fields: [
      { key: "quote_official_dollar", label: "Dólar oficial", step: "0.01" },
      { key: "quote_blue_dollar", label: "Dólar paralelo", step: "0.01" },
      { key: "quote_commission", label: "Comisión (USD)" },
      { key: "quote_documentation", label: "Documentación (USD)" },
      { key: "quote_flete", label: "Flete marítimo (USD)" },
    ],
  },
  {
    title: "Porcentajes (en decimal: 0.13 = 13%)",
    fields: [
      { key: "quote_fees_percent", label: "Fees", step: "0.0001" },
      { key: "quote_transfer_percent", label: "Transferencia", step: "0.0001" },
      { key: "quote_sure_percent", label: "Seguro", step: "0.0001" },
      { key: "quote_ga_percent", label: "GA", step: "0.0001" },
      { key: "quote_iva_percent", label: "IVA", step: "0.0001" },
      { key: "quote_ice_percent", label: "ICE", step: "0.0001" },
      { key: "quote_gasoline_dp_factor", label: "Factor gasolina/DP", step: "0.0001" },
    ],
  },
  {
    title: "Despacho / póliza (USD fijos)",
    fields: [
      { key: "quote_policy_garage_invoice", label: "Factura garaje" },
      { key: "quote_policy_agencia", label: "Agencia" },
      { key: "quote_policy_gas_and_sao", label: "Gas y SAO" },
      { key: "quote_policy_sales_invoice", label: "Factura venta" },
      { key: "quote_policy_storage", label: "Almacenaje" },
      { key: "quote_gto_pto", label: "Gasto puerto" },
      { key: "quote_gto_garage", label: "Gasto garaje" },
      { key: "quote_utility", label: "Utilidad" },
    ],
  },
];

export function SettingsForm({
  settings,
  action,
  showOwnerSettings = true,
}: {
  settings: AppSettings;
  action: (fd: FormData) => Promise<ActionResult>;
  showOwnerSettings?: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(fd: FormData) {
    setSaving(true);
    setError(null);
    setDone(false);
    const res = await action(fd);
    setSaving(false);
    if (res.error) return setError(res.error);
    setDone(true);
    router.refresh();
    setTimeout(() => setDone(false), 2000);
  }

  return (
    <form action={submit} className="space-y-6">
      {GROUPS.map((g) => (
        <div key={g.title} className="card p-5">
          <h3 className="mb-4 font-semibold">{g.title}</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {g.fields.map((f) => (
              <Field key={f.key} label={f.label}>
                <input
                  name={f.key}
                  type="number"
                  step={f.step ?? "0.01"}
                  defaultValue={String(settings[f.key] ?? 0)}
                  className="input tabular"
                />
              </Field>
            ))}
          </div>
        </div>
      ))}

      <div className="card p-5">
        <div className="flex items-start justify-between gap-6">
          {showOwnerSettings && (
            <div className="space-y-1">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  name="registration_open"
                  defaultChecked={settings.registration_open}
                />
                Permitir nuevos registros
              </label>
              <p className="text-xs text-(--color-ink-faint) max-w-sm">
                Cuando está apagado, el botón «Continuar con Google» no aparece en /login/panel. Los
                asesores existentes siguen pudiendo entrar con email y contraseña.
              </p>
            </div>
          )}
          <div className="ml-auto flex items-center gap-3">
            {done && (
              <span className="flex items-center gap-1 text-sm text-pine">
                <Check size={15} /> Guardado
              </span>
            )}
            {error && <span className="text-sm text-(--color-rust)">{error}</span>}
            <button type="submit" disabled={saving} className="btn btn-copper">
              {saving && <Loader2 size={15} className="animate-spin" />} Guardar configuración
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

/* ---------------- States manager ---------------- */

export function StatesManager({
  label,
  states,
  transitions,
  onCreate,
  onAddTransition,
  onRemoveTransition,
}: {
  label: string;
  states: { id: string; name: string; color: string, is_initial: boolean, allowed_roles: string[], is_final: boolean }[];
  transitions: { id: string; from_state_id: string; to_state_id: string }[];
  onCreate: (fd: FormData) => Promise<ActionResult>;
  onAddTransition: (from: string, to: string) => Promise<ActionResult>;
  onRemoveTransition: (id: string) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const nameById = new Map(states.map((s) => [s.id, s]));

  async function create(fd: FormData) {
    setBusy(true);
    setError(null);
    const res = await onCreate(fd);
    setBusy(false);
    if (res.error) return setError(res.error);
    setAdding(false);
    router.refresh();
  }
  async function addTrans() {
    if (!from || !to || from === to) return;
    setBusy(true);
    setError(null);
    const res = await onAddTransition(from, to);
    setBusy(false);
    if (res.error) return setError(res.error);
    setFrom("");
    setTo("");
    router.refresh();
  }
  async function removeTrans(id: string) {
    setBusy(true);
    await onRemoveTransition(id);
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-semibold">{label}</h3>
        <button onClick={() => setAdding((a) => !a)} className="btn btn-ghost btn-sm">
          <Plus size={14} /> Nuevo estado
        </button>
      </div>

      {/* States list */}
      <div className="flex flex-wrap gap-2">
        {states.map((st) => (
          <span
            key={st.id}
            className="badge border-transparent"
            style={{ background: st.color, color: contrastText(st.color) }}
          >
            {st.name}
            {st.is_initial && " ·inicial"}
            {st.is_final && " ·final"}
          </span>
        ))}
        {states.length === 0 && (
          <p className="text-sm text-(--color-ink-faint)">Sin estados configurados.</p>
        )}
      </div>

      {adding && (
        <form action={create} className="mt-4 grid gap-3 rounded border border-(--color-line) bg-(--color-surface-2) p-4 sm:grid-cols-2">
          <Field label="Nombre *">
            <input name="name" required className="input" />
          </Field>
          <Field label="Color">
            <input name="color" type="color" defaultValue="#a8541f" className="input h-10 p-1" />
          </Field>
          <Field label="Orden">
            <input name="sort_order" type="number" defaultValue={states.length} className="input" />
          </Field>
          <Field label="Descripción">
            <input name="description" className="input" />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_initial" /> Estado inicial
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_final" /> Estado final
          </label>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy} className="btn btn-copper btn-sm">
              {busy && <Loader2 size={14} className="animate-spin" />} Crear estado
            </button>
          </div>
        </form>
      )}

      {/* Transitions */}
      <div className="mt-5 border-t border-(--color-line) pt-4">
        <p className="kicker mb-3">Transiciones permitidas</p>
        <div className="mb-3 flex flex-wrap items-end gap-2">
          <select value={from} onChange={(e) => setFrom(e.target.value)} className="select w-auto text-sm">
            <option value="">Desde…</option>
            {states.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <ArrowRight size={16} className="mb-2 text-(--color-ink-faint)" />
          <select value={to} onChange={(e) => setTo(e.target.value)} className="select w-auto text-sm">
            <option value="">Hacia…</option>
            {states.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button onClick={addTrans} disabled={busy || !from || !to} className="btn btn-ghost btn-sm">
            <Plus size={14} /> Agregar
          </button>
        </div>
        <ul className="space-y-1.5">
          {transitions.map((t) => (
            <li
              key={t.id}
              className="flex items-center justify-between rounded border border-(--color-line) px-3 py-2 text-sm"
            >
              <span className="flex items-center gap-2">
                {nameById.get(t.from_state_id)?.name ?? "?"}
                <ArrowRight size={13} className="text-(--color-ink-faint)" />
                {nameById.get(t.to_state_id)?.name ?? "?"}
              </span>
              <button
                onClick={() => removeTrans(t.id)}
                disabled={busy}
                className="text-(--color-ink-faint) hover:text-(--color-rust)"
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
          {transitions.length === 0 && (
            <li className="text-sm text-(--color-ink-faint)">
              Sin transiciones: cualquier estado inicial estará disponible al empezar.
            </li>
          )}
        </ul>
      </div>

      {error && <p className="mt-3 text-sm text-(--color-rust)">{error}</p>}
    </div>
  );
}
