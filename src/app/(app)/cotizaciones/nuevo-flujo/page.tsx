import { Construction, Clock } from "lucide-react";

export default function NuevoFlujoPage() {
  return (
    <main className="flex min-h-[70vh] items-center justify-center px-6">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full border border-border bg-muted">
          <Construction className="h-10 w-10 text-amber-500 dark:text-amber-400" />
        </div>

        <h1 className="mb-3 text-3xl font-bold tracking-tight text-foreground">
          Estamos construyendo esta funcionalidad
        </h1>

        <p className="mb-6 text-muted-foreground">
          El nuevo flujo aún se encuentra en desarrollo. Estamos trabajando para
          ofrecerte una experiencia más rápida y eficiente.
        </p>

        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm text-muted-foreground">
          <Clock className="h-4 w-4" />
          Próximamente disponible
        </div>
      </div>
    </main>
  );
}
