import { NextRequest, NextResponse } from "next/server";

const ALLOWED_ORIGINS = [
  "cs.copart.com",
  "iaa.com",
  // "iaai.com",
  "iaa-ins.com",
];

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");
  if (!url) {
    return new NextResponse("Missing url", { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return new NextResponse("Invalid url", { status: 400 });
  }

  if (parsed.protocol !== "https:") {
    return new NextResponse("Only HTTPS allowed", { status: 400 });
  }

  const allowed = ALLOWED_ORIGINS.some((o) => parsed.hostname.endsWith(o));
  if (!allowed) {
    return new NextResponse("URL not allowed", { status: 403 });
  }

  try {
    const resp = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      cache: "force-cache",
    });
    if (!resp.ok) {
      return new NextResponse("Upstream error", { status: resp.status });
    }
    const buf = await resp.arrayBuffer();
    const ct = resp.headers.get("content-type") ?? "image/jpeg";
    return new NextResponse(buf, {
      headers: {
        "Content-Type": ct,
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return new NextResponse("Fetch failed", { status: 502 });
  }
}
