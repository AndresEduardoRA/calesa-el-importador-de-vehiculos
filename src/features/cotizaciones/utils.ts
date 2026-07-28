export type AdvisorNameFormat =
  | 'full'
  | 'first-name'
  | 'first-last'
  | 'initials'
  | 'first-two-initials'
  | 'initial-last'
  | 'first-initial'
export function formatAdvisorName(
  fullName: string,
  format: AdvisorNameFormat = 'initial-last',
): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) {
    return ''
  }
  const first = parts[0]!
  const second = parts[1]
  const last = second
  switch (format) {
    case 'full':
      return fullName.toUpperCase()
    case 'first-name':
      return first.toUpperCase()
    case 'first-last':
      return (last ? `${first} ${last}` : first).toUpperCase()
    case 'initials':
      return parts
        .map((part) => `${part[0]!}.`)
        .join(' ')
        .toUpperCase()
    case 'first-two-initials':
      return (
        second ? `${first[0]!}. ${second[0]!}.` : `${first[0]!}.`
      ).toUpperCase()
    case 'initial-last':
      return (last ? `${first[0]!}. ${last}` : `${first[0]!}.`).toUpperCase()
    case 'first-initial':
      return (last ? `${first} ${last[0]!}.` : first).toUpperCase()
    default: {
      const exhaustiveCheck: never = format
      return exhaustiveCheck
    }
  }
}
