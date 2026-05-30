import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

const COOKIE_NAME = "client_session";
const MAX_AGE = 30 * 24 * 60 * 60; // 30 days

function getSecret() {
  const s = process.env.CLIENT_SESSION_SECRET;
  if (!s) throw new Error("CLIENT_SESSION_SECRET is not set");
  return new TextEncoder().encode(s);
}

export type ClientSessionPayload = { lead_id: string };

export async function createClientSession(leadId: string) {
  const token = await new SignJWT({ lead_id: leadId })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(getSecret());

  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function getClientSession(): Promise<ClientSessionPayload | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return { lead_id: payload.lead_id as string };
  } catch {
    return null;
  }
}

export async function deleteClientSession() {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

/** For use in Edge middleware where cookies() is not available. */
export async function verifyClientSessionToken(
  request: NextRequest,
): Promise<ClientSessionPayload | null> {
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return { lead_id: payload.lead_id as string };
  } catch {
    return null;
  }
}
