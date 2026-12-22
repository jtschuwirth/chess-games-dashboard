/** A field's name, above it, with an optional line under the name. */
export function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <span className="flex flex-col">
      <span className="text-sm font-medium text-ink">{children}</span>
      {hint && <span className="text-sm text-ink-3">{hint}</span>}
    </span>
  )
}

/** The same name, with a short aside after it. */
export function Caption({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <span className="text-sm font-medium text-ink">
      {children}
      {hint && <span className="font-normal text-ink-3"> {hint}</span>}
    </span>
  )
}

/** One field of a form: its name above, a hint below, and an error in the hint's place. */
export function Field({
  label,
  hint,
  error,
  className = '',
  children,
}: {
  label: string
  hint?: React.ReactNode
  error?: string | null
  className?: string
  /** The control. */
  children: React.ReactNode
}) {
  return (
    <label className={`flex flex-col gap-1.5 min-w-0 ${className}`}>
      <span className="text-sm font-medium text-ink">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="text-sm text-loss">
          {error}
        </span>
      ) : (
        hint && <span className="text-sm text-ink-3">{hint}</span>
      )}
    </label>
  )
}
