"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Car, CreditCard, FileText } from "lucide-react";

const items = [
  { href: "/cliente", label: "Inicio", Icon: Home },
  { href: "/cliente/vehiculos", label: "Vehículos", Icon: Car },
  { href: "/cliente/pagos", label: "Pagos", Icon: CreditCard },
  { href: "/cliente/cotizaciones", label: "Cotizaciones", Icon: FileText },
];

export function ClienteNav() {
  const pathname = usePathname();

  return (
    <nav className="border-b border-(--color-line) bg-(--color-surface)">
      <div className="mx-auto flex max-w-4xl overflow-x-auto px-4 sm:px-6">
        {items.map(({ href, label, Icon }) => {
          const isActive = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                isActive
                  ? "border-brand-500 text-brand-600 dark:text-brand-400"
                  : "border-transparent text-(--color-ink-soft) hover:border-(--color-line-strong) hover:text-(--color-ink)"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
