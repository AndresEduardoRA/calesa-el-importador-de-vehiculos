"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2, Check, X, Trash2 } from "lucide-react";
import { Field } from "@/components/ui";

type ActionResult = { ok?: boolean; error?: string };

export function NewEventForm({
  action,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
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
      <button onClick={() => setOpen(true)} className="btn btn-copper btn-sm">
        <Plus size={15} /> Nuevo evento
      </button>
    );

  return (
    <form
      action={submit}
      className="card space-y-4 p-5"
    >
      <Field label="Título *">
        <input name="title" required className="input" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Inicio *">
          <input name="starts_at" type="datetime-local" required className="input" />
        </Field>
        <Field label="Fin">
          <input name="ends_at" type="datetime-local" className="input" />
        </Field>
      </div>
      <Field label="Lugar">
        <input name="location" className="input" />
      </Field>
      <Field label="Descripción">
        <textarea name="description" rows={2} className="textarea" />
      </Field>
      {error && <p className="text-sm text-[var(--color-rust)]">{error}</p>}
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

export function EventActions({
  id,
  status,
  onStatus,
  onDelete,
}: {
  id: string;
  status: string;
  onStatus: (id: string, status: "pending" | "completed" | "cancelled") => Promise<ActionResult>;
  onDelete: (id: string) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function go(fn: () => Promise<ActionResult>) {
    setBusy(true);
    await fn();
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="flex items-center gap-1">
      {status !== "completed" && (
        <button
          onClick={() => go(() => onStatus(id, "completed"))}
          disabled={busy}
          title="Marcar completado"
          className="rounded p-1.5 text-[var(--color-ink-faint)] hover:bg-[var(--color-pine-soft)] hover:text-[var(--color-pine)]"
        >
          <Check size={15} />
        </button>
      )}
      {status !== "cancelled" && (
        <button
          onClick={() => go(() => onStatus(id, "cancelled"))}
          disabled={busy}
          title="Cancelar"
          className="rounded p-1.5 text-[var(--color-ink-faint)] hover:bg-[var(--color-surface-2)]"
        >
          <X size={15} />
        </button>
      )}
      <button
        onClick={() => {
          if (confirm("¿Eliminar este evento?")) go(() => onDelete(id));
        }}
        disabled={busy}
        title="Eliminar"
        className="rounded p-1.5 text-[var(--color-ink-faint)] hover:text-[var(--color-rust)]"
      >
        <Trash2 size={15} />
      </button>
    </div>
  );
}
