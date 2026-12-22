/** One row of a filter: its name above, its control under it. */
export default function FilterRow({
  label,
  title,
  inline,
  children,
}: {
  label: string
  /** The name beside its control: a yes-or-no does not need two lines. */
  inline?: boolean
  /** What the row means, where the name cannot say it. */
  title?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={`flex min-w-0 ${inline ? 'items-center justify-between gap-3 flex-wrap' : 'flex-col gap-2'}`}
    >
      <span title={title} className="text-sm font-medium text-ink">
        {label}
      </span>
      <div className="flex gap-2 flex-wrap items-center min-w-0">{children}</div>
    </div>
  )
}
