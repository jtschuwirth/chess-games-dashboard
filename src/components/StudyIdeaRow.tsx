'use client'

import type { ComponentProps } from 'react'
import Button from '@/components/Button'
import DragHandle from '@/components/DragHandle'
import { TEXTAREA } from '@/components/ui'
import { LIFTED } from '@/lib/use-reorder'
import type { StudyIdea } from '@/types/chess'

/**
 * One bullet of a study.
 *
 * It reads as prose and writes as a textarea, switched by the page rather than by the
 * row: a study is something you open before a game to read, so a page made of input
 * boxes would be a page you have to decode. The controls that act on the bullet appear
 * only while editing, which keeps the read view to the thing you came for.
 */
export default function StudyIdeaRow({
  idea,
  editing,
  placeholder,
  onChange,
  onRemove,
  item,
  handle,
  lifted,
}: {
  idea: StudyIdea
  editing: boolean
  placeholder: string
  onChange: (next: StudyIdea) => void
  onRemove: () => void
  /** The list's reorder hook: what marks this row, and what its handle needs. */
  item: Record<string, string>
  handle: ComponentProps<typeof DragHandle>
  lifted: boolean
}) {
  if (!editing) {
    // a bullet with nothing written in it is not worth a line of its own when reading
    if (idea.text.trim().length === 0) return null
    return <li className="text-md leading-relaxed whitespace-pre-wrap marker:text-ink-3">{idea.text}</li>
  }

  return (
    <li {...item} className={`flex gap-2 items-start ${lifted ? `${LIFTED} p-1 -m-1` : ''}`}>
      <DragHandle {...handle} className="mt-2.5" />
      <textarea
        value={idea.text}
        onChange={event => onChange({ ...idea, text: event.target.value })}
        placeholder={placeholder}
        aria-label="Line"
        rows={2}
        className={TEXTAREA}
      />
      <Button kind="quiet" icon="trash" onClick={onRemove} title="Remove this line" aria-label="Remove this line" />
    </li>
  )
}
