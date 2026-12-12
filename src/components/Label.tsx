/** A field's heading in a form you write in, with an optional line under it. */
export function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-medium text-zinc-300">{children}</span>
      {hint && <span className="text-xs text-zinc-600">{hint}</span>}
    </div>
  )
}

/** A field's heading in small capitals, with an optional aside after it. */
export function Caption({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <span className="text-xs uppercase tracking-wide text-zinc-500">
      {children}
      {hint && <span className="normal-case tracking-normal text-zinc-600"> — {hint}</span>}
    </span>
  )
}
