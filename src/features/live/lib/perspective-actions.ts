"use server";

import { cookies } from "next/headers";
import { getCurrentProfile } from "@/features/auth/lib/auth";
import type { UserRole } from "@/types/database";
import { ALLOWED, PERSPECTIVE_COOKIE } from "./perspective-shared";

const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * Escribe la cookie de perspectiva. Valida contra ALLOWED[realRole];
 * ignora valores no permitidos. La cookie solo puede escribirse desde una
 * Server Action / Route Handler, por eso vive aquí (archivo "use server")
 * y no en perspective.ts.
 */
export async function setPerspective(role: UserRole): Promise<void> {
  const profile = await getCurrentProfile();
  const realRole: UserRole = profile?.role ?? "advisor";
  if (!ALLOWED[realRole].includes(role)) return;

  const cookieStore = await cookies();
  cookieStore.set(PERSPECTIVE_COOKIE, role, {
    path: "/",
    sameSite: "lax",
    maxAge: ONE_YEAR,
  });
}
