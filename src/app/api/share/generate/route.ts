import { NextRequest, NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/share/generate
 *
 * Genera el copy de marketing para una red social usando DeepSeek. Toda la
 * redacción la hace la IA (no plantillas). Los datos del asesor salen del perfil
 * autenticado en el servidor — nunca llegan desde el cliente ni hardcodeados.
 *
 *   Request:  { network: Network, vehicle?: string, referenceUrl?: string }
 *   Response: { text: string }   |   { error: string }
 */

type Network = "whatsapp" | "wa_status" | "facebook" | "tiktok";

// Estilo + presupuesto de tokens por red. max_tokens acotado = menos gasto.
const NETWORK_SPEC: Record<
  Network,
  { label: string; maxTokens: number; style: string }
> = {
  whatsapp: {
    label: "WhatsApp (chat directo)",
    maxTokens: 260,
    style:
      "Mensaje conversacional en primera persona para INICIAR un chat con un cliente potencial. NO es un anuncio: es cercano, breve y natural, como si le escribieras tú. Termina invitando a responder y firma con tu nombre.",
  },
  wa_status: {
    label: "Estado de WhatsApp",
    maxTokens: 110,
    style:
      "Estado de WhatsApp: MÁXIMO 40 palabras, muy llamativo, con emojis. Una sola idea de impacto + un CTA corto. Sin párrafos largos.",
  },
  facebook: {
    label: "Facebook (anuncio)",
    maxTokens: 650,
    style:
      "Anuncio largo, emocional y premium. Gancho potente en la primera línea, beneficios en viñetas con emojis, menciona la fecha de subasta si existe, cierra con un CTA claro y los datos de contacto del asesor.",
  },
  tiktok: {
    label: "TikTok",
    maxTokens: 220,
    style:
      "Gancho fuerte en la primera línea, texto muy corto y dinámico. Cierra con 4 a 6 hashtags relevantes al vehículo y a la importación de autos en Bolivia.",
  },
};

export async function POST(req: NextRequest) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "El asistente no está configurado (falta DEEPSEEK_API_KEY)." },
      { status: 500 },
    );
  }

  let body: { network?: unknown; vehicle?: unknown; referenceUrl?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const network = body.network as Network;
  const spec = NETWORK_SPEC[network];
  if (!spec) {
    return NextResponse.json({ error: "Red no válida." }, { status: 400 });
  }

  const vehicleRaw =
    typeof body.vehicle === "string" ? body.vehicle.trim() : "";
  const referenceUrl =
    typeof body.referenceUrl === "string" ? body.referenceUrl.trim() : "";
  const hasVehicle = vehicleRaw !== "" && vehicleRaw !== "Sin vehículo";

  // ── Datos reales del asesor (perfil autenticado) ─────────────────────────
  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  }

  const advisor: string[] = [`Nombre: ${profile.full_name}`];
  if (profile.phone) advisor.push(`Teléfono: ${profile.phone}`);
  if (profile.social_wa) advisor.push(`WhatsApp: ${profile.social_wa}`);
  if (profile.address) advisor.push(`Dirección: ${profile.address}`);
  if (profile.website) advisor.push(`Sitio web: ${profile.website}`);
  if (profile.social_fb) advisor.push(`Facebook: ${profile.social_fb}`);
  if (profile.social_ig) advisor.push(`Instagram: ${profile.social_ig}`);
  if (profile.social_tiktok) advisor.push(`TikTok: ${profile.social_tiktok}`);

  const vehicleBlock = hasVehicle
    ? `Vehículo:\n${vehicleRaw}${referenceUrl ? `\nURL: ${referenceUrl}` : ""}`
    : "Vehículo: NINGUNO. Promociona el SERVICIO de importación de vehículos (subastas de EE.UU. y proveedores de China hacia Bolivia: asesoría, transparencia, entrega puesta en Bolivia). No inventes datos de un vehículo específico.";

  try {
    const resp = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        stream: false,
        temperature: 1.1,
        max_tokens: spec.maxTokens,
        messages: [
          {
            role: "system",
            content:
              "Eres el redactor de marketing de una importadora de vehículos en Bolivia (trae autos de subastas de EE.UU. y de China). " +
              "Escribe en español boliviano, persuasivo y cercano. " +
              "Usa SOLO los datos de contacto del asesor que se te dan; no inventes nombres, teléfonos ni enlaces. " +
              "Devuelve ÚNICAMENTE el texto final listo para publicar: sin comillas, sin markdown y sin explicaciones.",
          },
          {
            role: "user",
            content: `Red: ${spec.label}\nEstilo: ${spec.style}\n\nDatos del asesor (úsalos tal cual donde corresponda):\n${advisor.join("\n")}\n\n${vehicleBlock}`,
          },
        ],
      }),
    });

    if (!resp.ok) {
      return NextResponse.json(
        { error: `El asistente respondió con un error (${resp.status}).` },
        { status: 502 },
      );
    }

    const data = (await resp.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const out = data.choices?.[0]?.message?.content?.trim();
    if (!out) {
      return NextResponse.json(
        { error: "El asistente no devolvió texto." },
        { status: 502 },
      );
    }

    return NextResponse.json({ text: out });
  } catch {
    return NextResponse.json(
      { error: "No se pudo conectar con el asistente." },
      { status: 502 },
    );
  }
}
