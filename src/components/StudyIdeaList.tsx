'use client'

import Button from '@/components/Button'
import StudyIdeaRow from '@/components/StudyIdeaRow'
import { useReorder } from '@/lib/use-reorder'
import type { StudyIdea } from '@/types/chess'

/**
 * One list of bullets — a whole section, or one side's main plans.
 *
 * The empty state is the section's own hint rather than "nothing here yet", because a
 * study you have not written is a prompt and not a gap: the page should say what belongs
 * in it. While editing it says nothing at all, since the placeholder in the first box is
 * already saying it.
 */
export default function StudyIdeaList({
  ideas,
  editing,
  hint,
  placeholder,
  addLabel,
  onChange,
  onRemove,
  onMove,
  onAdd,
}: {
  /** Already narrowed to this list — the page owns the flat array. */
  ideas: StudyIdea[]
  editing: boolean
  hint: string
  placeholder: string
  addLabel: string
  onChange: (id: string, next: StudyIdea) => void
  onRemove: (id: string) => void
  /** Move an idea to a position in this list. */
  onMove: (id: string, to: number) => void
  onAdd: () => void
}) {
  const written = ideas.filter(idea => idea.text.trim().length > 0)
  const reorder = useReorder(
    ideas.map(idea => idea.id),
    onMove,
  )

  if (!editing && written.length === 0) {
    return <p className="text-sm text-ink-3">{hint}</p>
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className={editing ? 'flex flex-col gap-2' : 'list-disc pl-5 flex flex-col gap-2 max-w-[64ch]'}>
        {reorder
          .arrange(ideas, idea => idea.id)
          .map(idea => (
            <StudyIdeaRow
              key={idea.id}
              item={reorder.item(idea.id)}
              handle={reorder.handle(idea.id)}
              lifted={reorder.dragging === idea.id}
              idea={idea}
              editing={editing}
              placeholder={placeholder}
              onChange={next => onChange(idea.id, next)}
              onRemove={() => onRemove(idea.id)}
            />
          ))}
      </ul>

      {editing && (
        <Button kind="quiet" size="sm" icon="plus" onClick={onAdd} className="self-start -ml-2.5">
          {addLabel}
        </Button>
      )}
    </div>
  )
}
