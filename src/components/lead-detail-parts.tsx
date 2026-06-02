"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Loader2,
  KeyRound,
  UserPlus,
  X,
  Copy,
  Check,
} from "lucide-react";
import { Field } from "@/components/ui";
import { followUpTypeLabel } from "@/lib/utils";
import { localInputToISO } from "@/lib/dates";
import type { Profile } from "@/types/database";

type ActionResult = { ok?: boolean; error?: string };

/* ---------------- Add follow-up ---------------- */

export function AddFollowUp({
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
    if (typeof ra === "string" && ra)
      fd.set("reminder_at", localInputToISO(ra) ?? ra);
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
        <Plus size={14} /> Registrar contacto
      </button>
    );

  return (
    <form
      action={submit}
      className="space-y-3 rounded border border-[var(--color-line)] bg-[var(--color-surface-2)] p-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tipo">
          <select name="type" className="select" defaultValue="call">
            {Object.entries(followUpTypeLabel).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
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
        <input
          type="checkbox"
          name="is_reminder"
          checked={reminder}
          onChange={(e) => setReminder(e.target.checked)}
        />
        Crear recordatorio
      </label>
      {reminder && (
        <Field label="Recordar el">
          <input
            name="reminder_at"
            type="datetime-local"
            required
            className="input"
          />
        </Field>
      )}
      {error && <p className="text-xs text-[var(--color-rust)]">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={saving}
          className="btn btn-copper btn-sm"
        >
          {saving && <Loader2 size={14} className="animate-spin" />} Guardar
        </button>
      </div>
    </form>
  );
}

/* ---------------- Share manager ---------------- */

export function ShareManager({
  advisors: initialAdvisors,
  sharedWith: initialSharedWith,
  onShare,
  onUnshare,
}: {
  advisors: Pick<Profile, "id" | "full_name">[];
  sharedWith: { advisor_id: string; name: string }[];
  onShare: (advisorId: string) => Promise<ActionResult>;
  onUnshare: (advisorId: string) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [sharedWith, setSharedWith] = useState(initialSharedWith);
  const [candidates, setCandidates] = useState(initialAdvisors);

  // Only sync from server props on mount, not on every render.
  // Syncing on every change fights the optimistic updates and causes the
  // "add flickers then disappears" bug.
  useEffect(() => {
    setSharedWith(initialSharedWith);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setCandidates(initialAdvisors);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function share(advisorId: string) {
    const picked = candidates.find((a) => a.id === advisorId);
    if (!picked) return;
    // Optimistic update
    setSharedWith((prev) => [
      ...prev,
      { advisor_id: advisorId, name: picked.full_name },
    ]);
    setCandidates((prev) => prev.filter((a) => a.id !== advisorId));
    setBusy(true);
    setError(null);
    const res = await onShare(advisorId);
    setBusy(false);
    if (res.error) {
      // Rollback
      setSharedWith((prev) => prev.filter((s) => s.advisor_id !== advisorId));
      setCandidates((prev) =>
        [...prev, picked].sort((a, b) =>
          a.full_name.localeCompare(b.full_name),
        ),
      );
      return setError(res.error);
    }
    setPicking(false);
    // Refresh in background so the server state is up to date, but the
    // useEffect deps are empty so it won't overwrite our local state.
    router.refresh();
  }

  async function unshare(advisorId: string) {
    const removed = sharedWith.find((s) => s.advisor_id === advisorId);
    if (!removed) return;
    // Optimistic update
    setSharedWith((prev) => prev.filter((s) => s.advisor_id !== advisorId));
    setCandidates((prev) =>
      [...prev, { id: advisorId, full_name: removed.name }].sort((a, b) =>
        a.full_name.localeCompare(b.full_name),
      ),
    );
    setBusy(true);
    setError(null);
    const res = await onUnshare(advisorId);
    setBusy(false);
    if (res.error) {
      // Rollback
      setSharedWith((prev) => [...prev, removed]);
      setCandidates((prev) => prev.filter((a) => a.id !== advisorId));
      return setError(res.error);
    }
    router.refresh();
  }

  return (
    <div className="space-y-2">
      {sharedWith.length > 0 ? (
        <ul className="space-y-1.5">
          {sharedWith.map((s) => (
            <li
              key={s.advisor_id}
              className="flex items-center justify-between rounded border border-[var(--color-line)] bg-[var(--color-surface-2)] px-3 py-2 text-sm"
            >
              {s.name}
              <button
                onClick={() => unshare(s.advisor_id)}
                disabled={busy}
                className="text-[var(--color-ink-faint)] hover:text-[var(--color-rust)]"
                aria-label="Quitar acceso"
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-[var(--color-ink-faint)]">
          No compartido con nadie.
        </p>
      )}

      {!picking ? (
        <button
          onClick={() => setPicking(true)}
          className="btn btn-ghost btn-sm"
        >
          <UserPlus size={14} /> Compartir
        </button>
      ) : (
        <div className="rounded border border-[var(--color-line)] bg-[var(--color-surface)] p-2">
          <div className="max-h-48 overflow-y-auto">
            {candidates.length === 0 ? (
              <p className="px-2 py-3 text-sm text-[var(--color-ink-faint)]">
                No hay más asesores disponibles.
              </p>
            ) : (
              candidates.map((a) => (
                <button
                  key={a.id}
                  onClick={() => share(a.id)}
                  disabled={busy}
                  className="block w-full rounded px-2 py-2 text-left text-sm hover:bg-[var(--color-surface-2)]"
                >
                  {a.full_name}
                </button>
              ))
            )}
          </div>
          <button
            onClick={() => setPicking(false)}
            className="mt-1 w-full text-center text-xs text-[var(--color-ink-faint)] hover:underline"
          >
            Cancelar
          </button>
        </div>
      )}
      {error && <p className="text-xs text-[var(--color-rust)]">{error}</p>}
    </div>
  );
}

/* ---------------- Portal password ---------------- */

export function PortalPassword({
  onRotate,
  leadPhone,
  leadName,
}: {
  onRotate: () => Promise<{ ok?: boolean; error?: string; password?: string }>;
  leadPhone: string;
  leadName: string;
}) {
  const [busy, setBusy] = useState(false);
  const [pwd, setPwd] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function rotate() {
    if (
      !confirm(
        "Se generará una nueva contraseña para el portal del cliente. ¿Continuar?",
      )
    )
      return;
    setBusy(true);
    setError(null);
    const res = await onRotate();
    setBusy(false);
    if (res.error) return setError(res.error);
    setPwd(res.password ?? null);
  }

  function copy() {
    if (!pwd) return;
    navigator.clipboard.writeText(pwd);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function buildWaUrl() {
    if (!pwd || !leadPhone) return null;
    const number = leadPhone.replace(/\D/g, "");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    const text = encodeURIComponent(
      `Hola ${leadName}, tu acceso al portal de cliente es:\nTeléfono: ${leadPhone}\nContraseña: ${pwd}\nIngresa en: ${siteUrl}/login`,
    );
    return `https://wa.me/${number}?text=${text}`;
  }

  const waUrl = buildWaUrl();

  return (
    <div className="space-y-2">
      <button onClick={rotate} disabled={busy} className="btn btn-ghost btn-sm">
        {busy ? (
          <Loader2 size={14} className="animate-spin" />
        ) : (
          <KeyRound size={14} />
        )}
        Generar contraseña de portal
      </button>
      {pwd && (
        <div className="flex items-center gap-2 rounded border border-[var(--color-copper)] bg-[var(--color-copper-soft)] px-3 py-2">
          <code className="tabular text-sm font-semibold text-[var(--color-copper-dark)]">
            {pwd}
          </code>
          <button
            onClick={copy}
            className="text-[var(--color-copper-dark)]"
            aria-label="Copiar"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
        </div>
      )}
      {pwd && (
        <p className="text-xs text-[var(--color-ink-faint)]">
          Cópiala ahora: por seguridad no se vuelve a mostrar.
        </p>
      )}
      {pwd && waUrl && (
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost btn-sm w-full"
        >
          Enviar por WhatsApp
        </a>
      )}
      {error && <p className="text-xs text-[var(--color-rust)]">{error}</p>}
    </div>
  );
}

/* ---------------- Acquire inactive lead ---------------- */

export function AcquireButton({
  onAcquire,
}: {
  onAcquire: () => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function acquire() {
    setBusy(true);
    setError(null);
    const res = await onAcquire();
    setBusy(false);
    if (res.error) return setError(res.error);
    router.refresh();
  }

  return (
    <div>
      <button
        onClick={acquire}
        disabled={busy}
        className="btn btn-copper btn-sm"
      >
        {busy && <Loader2 size={14} className="animate-spin" />} Tomar este lead
      </button>
      {error && (
        <p className="mt-1 text-xs text-[var(--color-rust)]">{error}</p>
      )}
    </div>
  );
}
