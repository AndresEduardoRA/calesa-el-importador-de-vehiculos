import "server-only";
import { cookies } from "next/headers";
import { getCurrentProfile } from "@/features/auth/lib/auth";
import type { UserRole } from "@/types/database";
import {
  ALLOWED,
  PERSPECTIVE_COOKIE,
  type Perspective,
} from "@/features/live/lib/perspective-shared";

/**
 * Perspectiva activa del usuario actual: valor de la cookie clampeado a
 * ALLOWED[realRole]. Si la cookie es inválida o no existe, cae al rol real.
 * Reutiliza getCurrentProfile() (cacheado por request, sin round-trip extra).
 *
 * Server-only: usa cookies() de next/headers. Los Client Components que
 * necesiten estos datos los reciben por props desde un Server Component.
 */
export async function getPerspective(): Promise<Perspective> {
  const profile = await getCurrentProfile();
  const realRole: UserRole = profile?.role ?? "advisor";
  const allowed = ALLOWED[realRole];

  const cookieStore = await cookies();
  const raw = cookieStore.get(PERSPECTIVE_COOKIE)?.value as UserRole | undefined;
  const role = raw && allowed.includes(raw) ? raw : realRole;

  return { role, realRole, allowed };
}
