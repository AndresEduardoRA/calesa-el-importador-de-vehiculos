"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2, Link2, Unlink, Trash2 } from "lucide-react";
import { Field } from "@/components/ui";
import { localInputToISO } from "@/lib/dates";
import type { LeadSafe } from "@/types/database";

type ActionResult = { ok?: boolean; error?: string };

export function AddVehicleFollowUp({
  action,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reminder, setReminder] = useState(false);

  async function submit(fd: FormData) {
    setSaving(true);
    setError(null);
    const ra = fd.get("reminder_at");
    if (typeof ra === "string" && ra) fd.set("reminder_at", localInputToISO(ra) ?? ra);
    const res = await action(fd);
    setSaving(false);
    if (res.error) return setError(res.error);
    setOpen(false);
    setReminder(false);
    router.refresh();
  }

  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="btn btn-ghost btn-sm">
        <Plus size={14} /> Agregar nota
      </button>
    );

  return (
    <form action={submit} className="space-y-3 rounded border border-[var(--color-line)] bg-[var(--color-surface-2)] p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tipo">
          <select name="type" className="select" defaultValue="note">
            <option value="note">Nota</option>
            <option value="call">Llamada</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="email">Email</option>
            <option value="visit">Visita</option>
            <option value="meeting">Reunión</option>
            <option value="other">Otro</option>
          </select>
        </Field>
        <Field label="Visibilidad">
          <select name="visibility" className="select" defaultValue="private">
            <option value="private">Privada</option>
            <option value="public">Pública</option>
          </select>
        </Field>
      </div>
      <Field label="Resumen *">
        <input name="summary" required className="input" />
      </Field>
      <Field label="Detalle">
        <textarea name="detail" rows={2} className="textarea" />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_reminder" checked={reminder} onChange={(e) => setReminder(e.target.checked)} />
        Es recordatorio
      </label>
      {reminder && (
        <Field label="Recordar el">
          <input name="reminder_at" type="datetime-local" required className="input" />
        </Field>
      )}
      {error && <p className="text-xs text-[var(--color-rust)]">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm">
          Cancelar
        </button>
        <button type="submit" disabled={saving} className="btn btn-copper btn-sm">
          {saving && <Loader2 size={14} className="animate-spin" />} Guardar
        </button>
      </div>
    </form>
  );
}

export function AddPayment({
  action,
  leadId,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  leadId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(fd: FormData) {
    setSaving(true);
    setError(null);
    const res = await action(fd);
    setSaving(false);
    if (res.error) return setError(res.error);
    setOpen(false);
    router.refresh();
  }

  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="btn btn-ghost btn-sm">
        <Plus size={14} /> Registrar pago
      </button>
    );

  return (
    <form action={submit} className="space-y-3 rounded border border-[var(--color-line)] bg-[var(--color-surface-2)] p-4">
      <input type="hidden" name="lead_id" value={leadId} />
      <Field label="Concepto *">
        <input name="concept" required className="input" placeholder="Anticipo, cuota 1…" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Monto USD">
          <input name="amount_usd" type="number" step="0.01" className="input" />
        </Field>
        <Field label="Monto BOB">
          <input name="amount_bob" type="number" step="0.01" className="input" />
        </Field>
        <Field label="Método">
          <select name="payment_method" className="select" defaultValue="cash">
            <option value="cash">Efectivo</option>
            <option value="transfer">Transferencia</option>
            <option value="card">Tarjeta</option>
            <option value="check">Cheque</option>
            <option value="other">Otro</option>
          </select>
        </Field>
        <Field label="Fecha">
          <input name="payment_date" type="date" className="input" defaultValue={new Date().toISOString().slice(0, 10)} />
        </Field>
      </div>
      <Field label="Referencia">
        <input name="reference" className="input" />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_confirmed" /> Confirmado
      </label>
      {error && <p className="text-xs text-[var(--color-rust)]">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm">Cancelar</button>
        <button type="submit" disabled={saving} className="btn btn-copper btn-sm">
          {saving && <Loader2 size={14} className="animate-spin" />} Guardar pago
        </button>
      </div>
    </form>
  );
}

export function LeadLinker({
  leads,
  currentLeadId,
  onLink,
  onUnlink,
  canUnlink,
}: {
  leads: LeadSafe[];
  currentLeadId: string | null;
  onLink: (leadId: string, notes: string | null) => Promise<ActionResult>;
  onUnlink: (notes: string | null) => Promise<ActionResult>;
  canUnlink: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  async function link(id: string) {
    setBusy(true);
    setError(null);
    const res = await onLink(id, null);
    setBusy(false);
    if (res.error) return setError(res.error);
    setPicking(false);
    router.refresh();
  }
  async function unlink() {
    if (!confirm("¿Desvincular este cliente del vehículo?")) return;
    setBusy(true);
    const res = await onUnlink(null);
    setBusy(false);
    if (res.error) return setError(res.error);
    router.refresh();
  }

  const current = leads.find((l) => l.id === currentLeadId);

  return (
    <div className="space-y-2">
      {current ? (
        <div className="flex items-center justify-between rounded border border-[var(--color-line)] bg-[var(--color-surface-2)] px-3 py-2.5">
          <div>
            <p className="text-sm font-medium">{current.full_name}</p>
            <p className="text-xs text-[var(--color-ink-faint)]">Cliente vinculado</p>
          </div>
          {canUnlink && (
            <button onClick={unlink} disabled={busy} className="btn btn-ghost btn-sm text-[var(--color-rust)]">
              <Unlink size={13} /> Desvincular
            </button>
          )}
        </div>
      ) : (
        <p className="text-sm text-[var(--color-ink-faint)]">Sin cliente vinculado.</p>
      )}

      {!picking ? (
        <button onClick={() => setPicking(true)} className="btn btn-ghost btn-sm">
          <Link2 size={14} /> {current ? "Cambiar cliente" : "Vincular cliente"}
        </button>
      ) : (
        <div className="rounded border border-[var(--color-line)] bg-[var(--color-surface)] p-2">
          <div className="max-h-56 overflow-y-auto">
            {leads.length === 0 ? (
              <p className="px-2 py-3 text-sm text-[var(--color-ink-faint)]">
                No tienes leads accesibles para vincular.
              </p>
            ) : (
              leads.map((l) => (
                <button
                  key={l.id}
                  onClick={() => link(l.id)}
                  disabled={busy}
                  className="flex w-full items-center justify-between rounded px-2 py-2 text-left text-sm hover:bg-[var(--color-surface-2)]"
                >
                  {l.full_name}
                  <span className="text-xs text-[var(--color-ink-faint)]">
                    {l.type === "client" ? "Cliente" : "Prospecto"}
                  </span>
                </button>
              ))
            )}
          </div>
          <button onClick={() => setPicking(false)} className="mt-1 w-full text-center text-xs text-[var(--color-ink-faint)] hover:underline">
            Cancelar
          </button>
        </div>
      )}
      {error && <p className="text-xs text-[var(--color-rust)]">{error}</p>}
    </div>
  );
}

/* ---------------- Delete vehicle button ---------------- */

export function DeleteVehicleButton({
  onDelete,
}: {
  onDelete: () => Promise<{ ok?: boolean; error?: string }>;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setBusy(true);
    setError(null);
    const res = await onDelete();
    setBusy(false);
    if (res.error) { setError(res.error); setConfirming(false); return; }
    router.push("/vehiculos");
    router.refresh();
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="btn btn-ghost btn-sm text-(--color-rust)"
      >
        <Trash2 size={14} /> Eliminar
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded border border-(--color-rust)/40 bg-(--color-rust)/5 p-3">
      <p className="text-sm font-medium text-(--color-rust)">
        ¿Eliminar este vehículo? Esta acción no se puede deshacer.
      </p>
      {error && <p className="text-xs text-(--color-rust)">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleDelete}
          disabled={busy}
          className="btn btn-sm"
          style={{ background: "var(--color-rust)", color: "#fff" }}
        >
          {busy && <Loader2 size={13} className="animate-spin" />} Confirmar eliminación
        </button>
        <button
          type="button"
          onClick={() => { setConfirming(false); setError(null); }}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
