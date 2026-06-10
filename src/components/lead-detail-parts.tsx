"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Plus,
  Loader2,
  KeyRound,
  UserPlus,
  X,
  Copy,
  Check,
  Target,
  ChevronRight,
  Trash2,
  Phone,
  MessageSquare,
  Mail,
  Users,
  MapPin,
  FileText,
  Clock,
} from "lucide-react";
import { Field } from "@/components/ui";
import { followUpTypeLabel } from "@/lib/utils";
import { localInputToISO } from "@/lib/dates";
import type { Profile, Opportunity, StateRow, StateTransition, OpportunityStatus, FollowUpType } from "@/types/database";

type ActionResult = { ok?: boolean; error?: string };

const FOLLOW_UP_ICON: Record<FollowUpType, React.ReactNode> = {
  call:      <Phone size={13} />,
  whatsapp:  <MessageSquare size={13} />,
  email:     <Mail size={13} />,
  meeting:   <Users size={13} />,
  visit:     <MapPin size={13} />,
  note:      <FileText size={13} />,
  other:     <Clock size={13} />,
};

/* ---------------- Add follow-up ---------------- */

export function AddFollowUp({
  action,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reminder, setReminder] = useState(false);
  const [selectedType, setSelectedType] = useState<FollowUpType>("call");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    fd.set("type", selectedType);
    const ra = fd.get("reminder_at");
    if (typeof ra === "string" && ra)
      fd.set("reminder_at", localInputToISO(ra) ?? ra);
    const res = await action(fd);
    setSaving(false);
    if (res.error) { toast.error(res.error); return; }
    toast.success("Contacto registrado");
    setOpen(false);
    setReminder(false);
    setSelectedType("call");
    router.refresh();
  }

  function close() {
    setOpen(false);
    setReminder(false);
    setSelectedType("call");
  }

  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="btn btn-copper btn-sm">
        <Plus size={14} /> Registrar contacto
      </button>
    );

  return (
    <form
      onSubmit={submit}
      className="mt-4 rounded-lg border border-(--color-line) bg-(--color-surface) p-4 space-y-4 shadow-sm"
    >
      {/* Tipo — botones visuales */}
      <div>
        <p className="label mb-2">Tipo de contacto</p>
        <div className="flex flex-wrap gap-2">
          {(Object.entries(followUpTypeLabel) as [FollowUpType, string][]).map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setSelectedType(v)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                selectedType === v
                  ? "border-(--color-copper) bg-(--color-copper) text-white"
                  : "border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) hover:border-(--color-copper)"
              }`}
            >
              {FOLLOW_UP_ICON[v]} {l}
            </button>
          ))}
        </div>
      </div>

      <Field label="Resumen *">
        <input
          name="summary"
          required
          className="input"
          placeholder="¿Qué pasó en este contacto?"
          autoFocus
        />
      </Field>

      <Field label="Detalle (opcional)">
        <textarea
          name="detail"
          rows={2}
          className="textarea"
          placeholder="Información adicional, compromisos, próximos pasos…"
        />
      </Field>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Field label="Visibilidad">
            <select name="visibility" className="select" defaultValue="private">
              <option value="private">Privada</option>
              <option value="public">Pública</option>
            </select>
          </Field>

          <label className="flex items-center gap-2 text-sm cursor-pointer pt-5">
            <input
              type="checkbox"
              name="is_reminder"
              checked={reminder}
              onChange={(e) => setReminder(e.target.checked)}
              className="rounded"
            />
            <span>Recordatorio</span>
          </label>
        </div>
      </div>

      {reminder && (
        <Field label="Fecha y hora del recordatorio">
          <input
            name="reminder_at"
            type="datetime-local"
            required
            className="input"
          />
        </Field>
      )}

      <div className="flex gap-2 border-t border-(--color-line) pt-3">
        <button
          type="submit"
          disabled={saving}
          className="btn btn-copper btn-sm"
        >
          {saving && <Loader2 size={14} className="animate-spin" />} Guardar
        </button>
        <button
          type="button"
          onClick={close}
          className="btn btn-ghost btn-sm"
        >
          Cancelar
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
  const [picking, setPicking] = useState(false);
  const [sharedWith, setSharedWith] = useState(initialSharedWith);
  const [candidates, setCandidates] = useState(initialAdvisors);

  useEffect(() => {
    setSharedWith(initialSharedWith);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setCandidates(initialAdvisors);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function share(advisorId: string) {
    const picked = candidates.find((a) => a.id === advisorId);
    if (!picked) return;
    setSharedWith((prev) => [...prev, { advisor_id: advisorId, name: picked.full_name }]);
    setCandidates((prev) => prev.filter((a) => a.id !== advisorId));
    setBusy(true);
    const res = await onShare(advisorId);
    setBusy(false);
    if (res.error) {
      setSharedWith((prev) => prev.filter((s) => s.advisor_id !== advisorId));
      setCandidates((prev) =>
        [...prev, picked].sort((a, b) => a.full_name.localeCompare(b.full_name)),
      );
      toast.error(res.error);
      return;
    }
    toast.success("Acceso compartido");
    setPicking(false);
    router.refresh();
  }

  async function unshare(advisorId: string) {
    const removed = sharedWith.find((s) => s.advisor_id === advisorId);
    if (!removed) return;
    setSharedWith((prev) => prev.filter((s) => s.advisor_id !== advisorId));
    setCandidates((prev) =>
      [...prev, { id: advisorId, full_name: removed.name }].sort((a, b) =>
        a.full_name.localeCompare(b.full_name),
      ),
    );
    setBusy(true);
    const res = await onUnshare(advisorId);
    setBusy(false);
    if (res.error) {
      setSharedWith((prev) => [...prev, removed]);
      setCandidates((prev) => prev.filter((a) => a.id !== advisorId));
      toast.error(res.error);
      return;
    }
    toast.success("Acceso revocado");
    router.refresh();
  }

  return (
    <div className="space-y-2">
      {sharedWith.length > 0 ? (
        <ul className="space-y-1.5">
          {sharedWith.map((s) => (
            <li
              key={s.advisor_id}
              className="flex items-center justify-between rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm"
            >
              {s.name}
              <button
                onClick={() => unshare(s.advisor_id)}
                disabled={busy}
                className="text-(--color-ink-faint) hover:text-(--color-rust)"
                aria-label="Quitar acceso"
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-(--color-ink-faint)">No compartido con nadie.</p>
      )}

      {!picking ? (
        <button onClick={() => setPicking(true)} className="btn btn-ghost btn-sm">
          <UserPlus size={14} /> Compartir con asesor
        </button>
      ) : (
        <div className="rounded border border-(--color-line) bg-(--color-surface) p-2">
          <div className="max-h-48 overflow-y-auto">
            {candidates.length === 0 ? (
              <p className="px-2 py-3 text-sm text-(--color-ink-faint)">
                No hay más asesores disponibles.
              </p>
            ) : (
              candidates.map((a) => (
                <button
                  key={a.id}
                  onClick={() => share(a.id)}
                  disabled={busy}
                  className="block w-full rounded px-2 py-2 text-left text-sm hover:bg-(--color-surface-2)"
                >
                  {a.full_name}
                </button>
              ))
            )}
          </div>
          <button
            onClick={() => setPicking(false)}
            className="mt-1 w-full text-center text-xs text-(--color-ink-faint) hover:underline"
          >
            Cancelar
          </button>
        </div>
      )}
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
  const [copied, setCopied] = useState(false);

  async function rotate() {
    if (!confirm("Se generará una nueva contraseña para el portal del cliente. ¿Continuar?"))
      return;
    setBusy(true);
    const res = await onRotate();
    setBusy(false);
    if (res.error) { toast.error(res.error); return; }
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
        {busy ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
        Generar contraseña de portal
      </button>
      {pwd && (
        <div className="flex items-center gap-2 rounded border border-(--color-copper) bg-copper-soft px-3 py-2">
          <code className="tabular text-sm font-semibold text-(--color-copper-dark)">{pwd}</code>
          <button onClick={copy} className="text-(--color-copper-dark)" aria-label="Copiar">
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
        </div>
      )}
      {pwd && (
        <p className="text-xs text-(--color-ink-faint)">
          Cópiala ahora: por seguridad no se vuelve a mostrar.
        </p>
      )}
      {pwd && waUrl && (
        <a href={waUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm w-full">
          Enviar por WhatsApp
        </a>
      )}
    </div>
  );
}

/* ---------------- Acquire inactive lead ---------------- */

export function AcquireButton({ onAcquire }: { onAcquire: () => Promise<ActionResult> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function acquire() {
    setBusy(true);
    const res = await onAcquire();
    setBusy(false);
    if (res.error) { toast.error(res.error); return; }
    toast.success("Lead adquirido");
    router.refresh();
  }

  return (
    <button onClick={acquire} disabled={busy} className="btn btn-copper btn-sm">
      {busy && <Loader2 size={14} className="animate-spin" />} Tomar este lead
    </button>
  );
}

/* ---------------- Delete follow-up button ---------------- */

export function DeleteFollowUpButton({
  onDelete,
}: {
  onDelete: () => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    const res = await onDelete();
    setBusy(false);
    if (res.error) { toast.error(res.error); return; }
    toast.success("Seguimiento eliminado");
    setConfirming(false);
    router.refresh();
  }

  if (!confirming)
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="text-(--color-ink-faint) hover:text-(--color-rust)"
        title="Eliminar seguimiento"
      >
        <Trash2 size={13} />
      </button>
    );

  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <button
        type="button"
        onClick={confirm}
        disabled={busy}
        className="rounded bg-(--color-rust) px-2 py-0.5 text-white hover:opacity-90 disabled:opacity-60"
      >
        {busy ? <Loader2 size={11} className="inline animate-spin" /> : "Eliminar"}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="rounded px-2 py-0.5 text-(--color-ink-soft) hover:underline"
      >
        Cancelar
      </button>
    </span>
  );
}

/* ---------------- Opportunities Panel ---------------- */

const STATUS_LABEL: Record<OpportunityStatus, string> = {
  open: "Abierta",
  won: "Ganada",
  lost: "Perdida",
  cancelled: "Cancelada",
};
const STATUS_CLASS: Record<OpportunityStatus, string> = {
  open: "badge",
  won: "badge badge-pine",
  lost: "badge badge-rust",
  cancelled: "badge",
};

type OppWithState = Opportunity & { stateName?: string; stateColor?: string };

export function OpportunitiesPanel({
  opportunities,
  states,
  transitions,
  role,
  canManage,
  onCreateOpportunity,
  onChangeState,
  // onDeleteOpportunity,
}: {
  leadId: string;
  opportunities: OppWithState[];
  states: StateRow[];
  transitions: StateTransition[];
  role: string;
  canManage?: boolean;
  onCreateOpportunity: (
    vehicleId: string | null,
    title: string | null,
    notes: string | null,
  ) => Promise<{ ok?: boolean; id?: string; error?: string }>;
  onChangeState: (
    opportunityId: string,
    toStateId: string,
    note: string | null,
  ) => Promise<{ ok?: boolean; error?: string }>;
  // onDeleteOpportunity?: (opportunityId: string) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [createTitle, setCreateTitle] = useState("");
  const [createNotes, setCreateNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [changingOpp, setChangingOpp] = useState<string | null>(null);
  const [changeNote, setChangeNote] = useState("");
  const [deletingOpp, setDeletingOpp] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // async function handleDelete(oppId: string) {
  //   if (!onDeleteOpportunity) return;
  //   setDeleteBusy(true);
  //   const res = await onDeleteOpportunity(oppId);
  //   setDeleteBusy(false);
  //   if (res.error) { toast.error(res.error); return; }
  //   toast.success("Oportunidad eliminada");
  //   setDeletingOpp(null);
  //   router.refresh();
  // }

  async function handleCreate() {
    setSaving(true);
    const res = await onCreateOpportunity(null, createTitle || null, createNotes || null);
    setSaving(false);
    if (res.error) { toast.error(res.error); return; }
    toast.success("Oportunidad creada");
    setCreating(false);
    setCreateTitle("");
    setCreateNotes("");
    router.refresh();
  }

  async function handleChangeState(oppId: string, toStateId: string) {
    const res = await onChangeState(oppId, toStateId, changeNote || null);
    if (res.error) { toast.error(res.error); return; }
    toast.success("Etapa actualizada");
    setChangingOpp(null);
    setChangeNote("");
    router.refresh();
  }

  function getTargets(opp: OppWithState): StateRow[] {
    if (opp.current_state_id) {
      const allowed = transitions
        .filter((t) => t.from_state_id === opp.current_state_id)
        .map((t) => t.to_state_id);
      return states
        .filter((st) => allowed.includes(st.id))
        .filter((st) => st.allowed_roles.length === 0 || st.allowed_roles.includes(role as never));
    }
    return states.filter((st) => st.is_initial);
  }

  return (
    <div className="space-y-3">
      {opportunities.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">Sin oportunidades registradas.</p>
      ) : (
        <div className="space-y-2">
          {opportunities.map((opp) => {
            const targets = getTargets(opp);
            const isChanging = changingOpp === opp.id;
            const isDeleting = deletingOpp === opp.id;
            const status = (opp.status as OpportunityStatus) ?? "open";
            return (
              <div
                key={opp.id}
                className="rounded border border-(--color-line) bg-(--color-surface-2) p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className={STATUS_CLASS[status]}>{STATUS_LABEL[status]}</span>
                  {opp.stateName && (
                    <span
                      className="rounded px-2 py-0.5 text-xs font-medium text-white"
                      style={{ background: opp.stateColor ?? "var(--color-ink-faint)" }}
                    >
                      {opp.stateName}
                    </span>
                  )}
                  {opp.title && (
                    <span className="text-sm font-medium">{opp.title}</span>
                  )}
                  <span className="ml-auto font-mono text-xs text-(--color-ink-faint)">
                    {opp.id.slice(0, 8)}
                  </span>
                  {/* {canManage && onDeleteOpportunity && deletingOpp !== opp.id && (
                    <button
                      type="button"
                      onClick={() => setDeletingOpp(opp.id)}
                      className="text-(--color-ink-faint) hover:text-(--color-rust)"
                      title="Eliminar oportunidad"
                    >
                      <Trash2 size={13} />
                    </button>
                  )} */}
                </div>
                {/* {deletingOpp === opp.id && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-(--color-line) pt-2 text-xs">
                    <span className="text-(--color-ink-soft)">¿Eliminar esta oportunidad?</span>
                    <button
                      type="button"
                      onClick={() => handleDelete(opp.id)}
                      disabled={deleteBusy}
                      className="rounded bg-(--color-rust) px-2 py-0.5 text-white hover:opacity-90 disabled:opacity-60"
                    >
                      {deleteBusy ? <Loader2 size={11} className="inline animate-spin" /> : "Eliminar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingOpp(null)}
                      className="rounded px-2 py-0.5 text-(--color-ink-soft) hover:underline"
                    >
                      Cancelar
                    </button>
                  </div>
                )} */}
                {opp.notes && (
                  <p className="mt-1 text-xs text-(--color-ink-soft)">{opp.notes}</p>
                )}

                {targets.length > 0 && !isChanging && (
                  <button
                    type="button"
                    onClick={() => { setChangingOpp(opp.id); setChangeNote(""); }}
                    className="mt-2 flex items-center gap-1 text-xs text-(--color-copper) hover:underline"
                  >
                    <ChevronRight size={12} /> Cambiar etapa
                  </button>
                )}

                {isChanging && (
                  <div className="mt-2 space-y-2 border-t border-(--color-line) pt-2">
                    <div className="flex flex-wrap gap-1">
                      {targets.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => handleChangeState(opp.id, st.id)}
                          className="rounded px-2 py-1 text-xs font-medium text-white transition-opacity hover:opacity-80"
                          style={{ background: st.color ?? "var(--color-copper)" }}
                        >
                          {st.name}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      className="input text-xs"
                      placeholder="Nota opcional…"
                      value={changeNote}
                      onChange={(e) => setChangeNote(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setChangingOpp(null)}
                      className="btn btn-ghost btn-sm text-xs"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!creating ? (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="btn btn-ghost btn-sm"
        >
          <Plus size={13} /> Nueva oportunidad
        </button>
      ) : (
        <div className="rounded border border-(--color-line) bg-(--color-surface-2) p-3 space-y-2">
          <p className="text-sm font-medium">Nueva oportunidad</p>
          <input
            type="text"
            className="input"
            placeholder="Título (opcional)"
            value={createTitle}
            onChange={(e) => setCreateTitle(e.target.value)}
          />
          <textarea
            className="textarea"
            rows={2}
            placeholder="Notas (opcional)"
            value={createNotes}
            onChange={(e) => setCreateNotes(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCreate}
              disabled={saving}
              className="btn btn-copper btn-sm"
            >
              {saving && <Loader2 size={13} className="animate-spin" />} Crear
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="btn btn-ghost btn-sm"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
