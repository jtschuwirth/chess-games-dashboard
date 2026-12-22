import Button from '@/components/Button'

/**
 * The two halves of saving one piece of a larger document — a day of a plan, an
 * exercise of a sheet, a move of a review, the template week: an amber dot saying it
 * has changes only on this device, and the small Save that writes it alone. A dot
 * rather than the word, because on a list of eighty-four days a word is a column of
 * noise. Five screens drew both their own way.
 */
export function UnsavedDot({ title = 'Only on this device' }: { title?: string }) {
  return <span title={title} role="img" aria-label={title} className="w-2 h-2 rounded-full bg-mistake shrink-0" />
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
      <Button kind="default" size="sm" onClick={onSave} disabled={disabled} busy={saving} title={title}>
        Save
      </Button>
      {saved && <span className="text-sm text-win shrink-0">Saved</span>}
    </>
  )
}
