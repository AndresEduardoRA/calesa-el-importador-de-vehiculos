import { ShieldAlert } from "lucide-react";

export default function BlockedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="card max-w-md p-10 text-center">
        <ShieldAlert className="mx-auto text-[var(--color-rust)]" size={40} />
        <h1 className="mt-4 text-2xl font-bold">Cuenta bloqueada</h1>
        <p className="mt-2 text-sm text-[var(--color-ink-soft)]">
          Tu acceso ha sido suspendido por un administrador. Si crees que es un
          error, contacta al dueño del sistema.
        </p>
        <form action="/auth/signout" method="post" className="mt-6">
          <button className="btn btn-ghost w-full">Cerrar sesión</button>
        </form>
      </div>
    </main>
  );
}
