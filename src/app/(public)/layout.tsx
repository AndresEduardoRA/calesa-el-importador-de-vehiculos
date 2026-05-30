import Link from "next/link";
// import { Globe } from "lucide-react";
import { Logo } from "@/components/logo";
import { TopbarPublic } from "@/components/topbar-public";
import {
  // FaInstagram,
  FaFacebook,
  FaTiktok,
  // FaXTwitter,
  // FaWhatsapp,
  // FaYoutube,
} from "react-icons/fa6";
import { navItems } from "@/data/nav";

export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const socialItems = [
    // {
    //   href: "https://wa.me/+59177053462",
    //   label: "WhatsApp",
    //   Icon: FaWhatsapp,
    // },
    {
      href: "https://www.facebook.com/elimportadordevehiculos",
      label: "Facebook",
      Icon: FaFacebook,
    },
    // {
    //   href: "https://instagram.com/yourprofile",
    //   label: "Instagram",
    //   Icon: FaInstagram,
    // },
    {
      href: "https://www.tiktok.com/@elimportadorvehiculosbo",
      label: "TikTok",
      Icon: FaTiktok,
    },
    // {
    //   href: "https://x.com/yourprofile",
    //   label: "X / Twitter",
    //   Icon: FaXTwitter,
    // },
    // {
    //   href: "https://youtube.com/yourchannel",
    //   label: "YouTube",
    //   Icon: FaYoutube,
    // },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <TopbarPublic />

      <main className="flex-1">{children}</main>

      <footer className="border-t border-(--color-line) bg-(--color-surface-2)">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
            {/* Brand */}
            <div className="space-y-4">
              <Logo />
              <p className="max-w-xs text-sm leading-relaxed text-(--color-ink-soft)">
                Importación de vehículos desde Estados Unidos a Bolivia. Proceso
                seguro, rápido y transparente.
              </p>
            </div>

            {/* Navigation */}
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-(--color-ink-faint)">
                Navegación
              </p>
              <ul className="space-y-2.5">
                {navItems.map(({ href, label }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      className="text-sm text-(--color-ink-soft) transition hover:text-(--color-ink)"
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Social */}
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-(--color-ink-faint)">
                Síguenos
              </p>
              {socialItems.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {socialItems.map(({ href, label, Icon }) => (
                    <a
                      key={label}
                      href={href}
                      aria-label={label}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-(--color-line) bg-(--color-surface) text-(--color-ink-faint) transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-500 dark:hover:border-brand-700 dark:hover:bg-brand-900/30"
                    >
                      <Icon size={15} />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Bottom bar */}
          <div className="mt-10 border-t border-(--color-line) pt-6 text-center">
            <p className="text-xs text-(--color-ink-faint)">
              © {new Date().getFullYear()} Importadora. Todos los derechos
              reservados.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
