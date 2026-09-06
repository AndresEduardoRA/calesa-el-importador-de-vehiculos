export function InlineWarning({
  message,
}: {
  message?: string | null | undefined
}) {
  if (!message) {
    return null
  }
  return (
    <p className="mt-1 text-xs text-orange-700 dark:text-orange-400">
      {message}
    </p>
  )
}
