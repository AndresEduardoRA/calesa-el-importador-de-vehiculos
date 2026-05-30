"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, Phone, Lock, AlertCircle } from "lucide-react";
import { authenticateClient } from "./actions";

function validatePhone(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 8) return true;
  if (digits.length === 11 && digits.startsWith("591")) return true;
  return false;
}

export function ClientLoginForm() {
  const params = useSearchParams();
  const reason = params.get("reason");
  const errorParam = params.get("error");

  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!validatePhone(phone)) {
      setError(
        "Número inválido. Usa 8 dígitos (ej. 70000000) o con código de país (+591 70000000).",
      );
      return;
    }
    if (password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    setLoading(true);
    setError(null);
    const fd = new FormData();
    fd.set("phone", phone);
    fd.set("password", password);
    const res = await authenticateClient(fd);
    if (res?.error) {
      setError(res.error);
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {errorParam === "registration_closed" && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-(--color-rust) bg-(--color-rust-soft) px-4 py-3 text-sm text-(--color-rust)">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          El registro de nuevos asesores está cerrado. Contacta al administrador.
        </div>
      )}
      {reason === "expired" && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-(--color-rust) bg-(--color-rust-soft) px-4 py-3 text-sm text-(--color-rust)">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          Tu sesión ha expirado. Vuelve a ingresar.
        </div>
      )}

      <div className="space-y-1">
        <label className="label">Teléfono</label>
        <div className="relative">
          <Phone
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="input pl-9"
            placeholder="+591 70000000"
            autoComplete="tel"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="label">Contraseña</label>
        <div className="relative">
          <Lock
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input pl-9"
            placeholder="••••••••"
            autoComplete="current-password"
          />
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-(--color-rust) bg-(--color-rust-soft) px-4 py-3 text-sm text-(--color-rust)">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-brand-500/25 transition hover:bg-brand-600 disabled:opacity-60"
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        Ingresar al portal
      </button>

      <p className="text-center text-xs text-(--color-ink-faint)">
        Tu asesor te entregó las credenciales de acceso.
      </p>
    </form>
  );
}
