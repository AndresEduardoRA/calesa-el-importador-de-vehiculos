"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { visibleNav, liveNav } from "@/lib/nav";
import { PerspectiveSwitcher } from "@/components/layout/perspective-switcher";
import { cn, roleLabel } from "@/lib/utils";
import type { Profile, UserRole } from "@/types/database";
import Image from "next/image";
import { Plus } from "lucide-react";
import { PERSPECTIVE_LABEL } from "@/features/live/lib/perspective-shared";

export function Sidebar({
  profile,
  perspective,
  allowed,
  live,
}: {
  profile: Profile;
  perspective: UserRole;
  allowed: UserRole[];
  live: boolean;
}) {
  const pathname = usePathname();
  const sections = live ? liveNav() : visibleNav(perspective);

  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-(--color-line) bg-(--color-surface) lg:flex">
      <div className="flex px-5 py-8">
        <Link href="/dashboard">
          <Image
            className="mx-auto block dark:hidden"
            src="/img/logo-text.png"
            alt="Logo"
            width={150}
            height={40}
          />
          <Image
            className="mx-auto hidden dark:block"
            src="/img/logo-text-dark.png"
            alt="Logo"
            width={150}
            height={40}
          />
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-5 pb-8">
        <PerspectiveSwitcher
          current={perspective}
          allowed={allowed}
          labels={PERSPECTIVE_LABEL}
        />

        <Link href="/cotizaciones/nuevo" className="btn btn-primary w-full mb-6">
          <Plus size={16} /> Nueva cotización
        </Link>

        {sections.map((section) => (
          <div key={section.section} className="mb-4">
            <p className="mb-4 text-xs uppercase flex leading-5 text-(--color-ink-faint)">
              {section.section}
            </p>
            <ul className="space-y-1.5">
              {section.items.map((item) => {
                const active =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                        active
                          ? "bg-brand-50 text-brand-700 font-medium dark:bg-brand-500/15 dark:text-brand-400"
                          : "text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-white/90",
                      )}
                    >
                      <item.icon size={20} className="shrink-0" />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-(--color-line) p-3">
        <div className="flex items-center gap-3 rounded px-2 py-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-copper-soft text-xs font-bold text-(--color-copper-dark)">
            {profile.full_name.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{profile.full_name}</p>
            <p className="text-xs text-(--color-ink-faint)">
              {roleLabel[profile.role]}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}
