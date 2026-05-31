"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { ThemeToggle } from "./theme-toggle";
import { navItems } from "@/data/nav";

export function TopbarPublic() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 w-full ${
        scrolled
          ? "bg-(--color-surface)/85 backdrop-blur-md shadow-sm py-2"
          : "bg-transparent h-auto py-4"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 flex h-16 items-center justify-between">
        <Link href="/" className="flex items-center">
          <Image
            className="block dark:hidden"
            src="/img/logo-text.png"
            alt="Logo"
            width={150}
            height={40}
            priority
          />
          <Image
            className="hidden dark:block"
            src="/img/logo-text-dark.png"
            alt="Logo"
            width={150}
            height={40}
            priority
          />
        </Link>

        <nav className="hidden items-center gap-2 lg:flex">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`btn btn-sm font-light ${
                item.primary ? "btn-primary" : "btn-link"
              }`}
            >
              {item.label}
            </Link>
          ))}
          <ThemeToggle />
        </nav>

        <div className="flex items-center gap-2 lg:hidden">
          <ThemeToggle />
          <button
            type="button"
            aria-label={mobileOpen ? "Cerrar menú" : "Abrir menú"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-(--color-line-strong) bg-(--color-surface) text-foreground transition-colors"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="absolute inset-x-0 top-full mt-2 mx-3 lg:hidden">
          <nav className="rounded-2xl border border-(--color-line) bg-(--color-surface)/95 backdrop-blur-md shadow-xl overflow-hidden">
            <div className="flex flex-col gap-2 px-2 py-4">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition-colors ${
                    item.primary
                      ? "bg-brand-500 text-white hover:bg-brand-600"
                      : "text-(--color-ink) hover:bg-(--color-surface-2)"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
