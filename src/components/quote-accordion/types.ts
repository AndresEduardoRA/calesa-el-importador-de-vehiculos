export type Network = "whatsapp" | "wa_status" | "facebook" | "tiktok";

export type ActionResult = Promise<{ ok?: boolean; error?: string }>;

export type CopyMode = "img" | "txt" | "both" | null;
