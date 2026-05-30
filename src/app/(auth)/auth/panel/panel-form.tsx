"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, Mail, Lock, AlertCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function AdvisorLoginForm({
  registrationOpen,
}: {
  registrationOpen: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      setError(error.message); // en vez de "Correo o contraseña incorrectos."
      setLoading(false);
      return;
    }
    router.push(params.get("next") || "/dashboard");
    router.refresh();
  }

  async function loginWithGoogle() {
    setGoogleLoading(true);
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1">
          <label className="label">Correo electrónico</label>
          <div className="relative">
            <Mail
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input pl-9"
              placeholder="tu@correo.com"
              autoComplete="email"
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
          Ingresar
        </button>
      </form>

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-(--color-line)" />
        <span className="text-xs text-(--color-ink-faint)">o</span>
        <div className="h-px flex-1 bg-(--color-line)" />
      </div>
      <button
        onClick={loginWithGoogle}
        disabled={googleLoading}
        className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-(--color-line) bg-(--color-surface) px-7 py-3.5 text-sm font-semibold text-(--color-ink) transition hover:bg-(--color-surface-2) disabled:opacity-60"
      >
        {googleLoading ? (
          <Loader2 size={16} className="animate-spin" />
        ) : (
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908C16.658 14.408 17.64 12.1 17.64 9.2z"
            />
            <path
              fill="#34A853"
              d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
            />
            <path
              fill="#FBBC05"
              d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
            />
            <path
              fill="#EA4335"
              d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 6.29C4.672 4.163 6.656 3.58 9 3.58z"
            />
          </svg>
        )}
        Continuar con Google
      </button>

      {registrationOpen ?? (
        <p className="text-center text-xs text-(--color-ink-faint)">
          Registros nuevos cerrados — los asesores existentes pueden entrar con
          email y contraseña.
        </p>
      )}
    </div>
  );
}

// {
//   registrationOpen ? (
//     <>
//       <div className="flex items-center gap-3">
//         <div className="h-px flex-1 bg-(--color-line)" />
//         <span className="text-xs text-(--color-ink-faint)">o</span>
//         <div className="h-px flex-1 bg-(--color-line)" />
//       </div>
//       <button
//         onClick={loginWithGoogle}
//         disabled={googleLoading}
//         className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-(--color-line) bg-(--color-surface) px-7 py-3.5 text-sm font-semibold text-(--color-ink) transition hover:bg-(--color-surface-2) disabled:opacity-60"
//       >
//         {googleLoading ? (
//           <Loader2 size={16} className="animate-spin" />
//         ) : (
//           <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
//             <path
//               fill="#4285F4"
//               d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908C16.658 14.408 17.64 12.1 17.64 9.2z"
//             />
//             <path
//               fill="#34A853"
//               d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
//             />
//             <path
//               fill="#FBBC05"
//               d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
//             />
//             <path
//               fill="#EA4335"
//               d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 6.29C4.672 4.163 6.656 3.58 9 3.58z"
//             />
//           </svg>
//         )}
//         Continuar con Google
//       </button>
//     </>
//   ) : (
//     <p className="text-center text-xs text-(--color-ink-faint)">
//       Registros nuevos cerrados — los asesores existentes pueden entrar con
//       email y contraseña.
//     </p>
//   );
// }
