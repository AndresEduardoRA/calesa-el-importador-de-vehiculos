export function num(v: FormDataEntryValue | null): number {
  const n = Number((v as string | null)?.trim())
  return Number.isFinite(n) ? n : 0
}

export function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim()
  return t ? t : null
}
