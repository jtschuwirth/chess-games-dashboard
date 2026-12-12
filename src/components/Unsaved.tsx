/**
 * The two halves of saving one piece of a larger document — a day of a plan, an
 * exercise of a sheet, a move of a review, the template week: an amber dot saying it
 * has changes only on this device, and the small Save that writes it alone. A dot
 * rather than the word, because on a list of eighty-four days a word is a column of
 * noise. Five screens drew both their own way.
 */
export function UnsavedDot({ title = 'Only on this device' }: { title?: string }) {
  return <span title={title} className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
}

export function SaveOne({
  onSave,
  saving,
  disabled = false,
  title,
  saved = false,
}: {
  onSave: () => void
  saving: boolean
  disabled?: boolean
  /** What it saves, or why it cannot. */
  title?: string
  /** Just written, with nothing changed since: says so for a moment. */
  saved?: boolean
}) {
  return (
    <>
      <button
        type="button"
        onClick={onSave}
        disabled={disabled || saving}
        title={title}
        className="px-2.5 py-1 text-xs rounded-lg bg-zinc-100 text-zinc-900 font-medium hover:bg-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
      >
        {saving ? 'Saving…' : 'Save'}
      </button>
      {saved && <span className="text-xs text-emerald-400 shrink-0">Saved</span>}
    </>
  )
}
