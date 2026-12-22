import Icon from '@/components/ui/Icon'

/** Something attached to what you are writing, and the press that takes it off. */
export default function RemovableTag({
  onRemove,
  title = 'Remove',
  children,
}: {
  onRemove: () => void
  title?: string
  children: React.ReactNode
}) {
  return (
    <span className="inline-flex items-center h-[26px] max-nav:h-9 pl-2 rounded-tag bg-fill-you text-you text-sm max-w-full">
      <span className="truncate">{children}</span>
      <button
        type="button"
        onClick={onRemove}
        title={title}
        aria-label={title}
        className="h-full px-1.5 shrink-0 hover:text-ink transition-colors"
      >
        <Icon name="close" size="w-3 h-3" />
      </button>
    </span>
  )
}
