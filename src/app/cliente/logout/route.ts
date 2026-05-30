import { NextResponse } from "next/server";
import { deleteClientSession } from "@/lib/client-session";

export async function GET() {
  await deleteClientSession();
  return NextResponse.redirect(new URL("/", process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"));
}
