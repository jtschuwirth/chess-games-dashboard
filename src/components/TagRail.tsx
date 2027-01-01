'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import DragHandle from '@/components/DragHandle'
import {
  STUDY_TAG_SWATCH,
  moveShownTag,
  sectionsByTag,
  studyTagName,
  type StudyTag,
} from '@/lib/study-tags'
import { LIFTED, useReorder } from '@/lib/use-reorder'

/** The filters down the side of a list, folded behind a button on a phone. */
export function Rail({
  picked,
  onClear,
  children,
}: {
  /** How many are on. */
  picked: number
  onClear: () => void
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="nav:sticky nav:top-6 flex flex-col gap-4 min-w-0">
      <Button
        kind="default"
        icon="sliders"
        className="nav:hidden self-start"
        aria-expanded={open}
        onClick={() => setOpen(now => !now)}
      >
        {picked > 0 ? `Filters, ${picked} on` : 'Filters'}
      </Button>
      <div className={`flex flex-col gap-5 ${open ? '' : 'max-nav:hidden'}`}>
        {children}
        {picked > 0 && (
          <Button kind="quiet" size="sm" className="self-start" onClick={onClear}>
            Clear filters
          </Button>
        )}
      </div>
    </div>
  )
}

/** One filter down the side of the list, and a chip on a phone. */
export function RailItem({
  on,
  count,
  dot,
  className = '',
  onClick,
  children,
}: {
  on: boolean
  count: number
  dot?: string
  className?: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={count === 0 && !on}
      onClick={onClick}
      className={`flex items-center gap-2 min-h-[30px] max-nav:min-h-[38px] px-2.5 py-1 rounded-control border text-sm text-left transition-colors disabled:opacity-45 ${
        on
          ? 'bg-fill-you border-you text-you'
          : 'border-transparent max-nav:border-line-strong text-ink-2 enabled:hover:text-ink enabled:hover:bg-raised'
      } ${className}`}
    >
      {dot && <span aria-hidden="true" className={`w-[7px] h-[7px] shrink-0 rounded-full ${dot}`} />}
      <span className="min-w-0 flex-1">{children}</span>
      <span className={`text-xs ${on ? '' : 'text-ink-3'}`}>{count}</span>
    </button>
  )
}

export function RailGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-ink nav:px-2.5">{label}</span>
      <div className="flex nav:flex-col max-nav:flex-wrap gap-0.5 max-nav:gap-2">{children}</div>
    </div>
  )
}

function swatch(tag: string, vocabulary: StudyTag[]): string | undefined {
  const color = vocabulary.find(entry => entry.id === tag)?.color
  return color && color !== 'zinc' ? STUDY_TAG_SWATCH[color] : undefined
}

/**
 * The tags as filters, dragged by the handle into the order the list is sectioned in. A
 * word the vocabulary does not hold has no place to keep, so it stays last with no handle.
 */
export function TagRail({
  tags,
  vocabulary,
  picked,
  counts,
  onPick,
  onArrange,
}: {
  /** The tags offered, in order. */
  tags: string[]
  vocabulary: StudyTag[]
  picked: string[]
  counts: Map<string, number>
  onPick: (tag: string) => void
  onArrange: (vocabulary: StudyTag[]) => void
}) {
  const filed = tags.filter(tag => vocabulary.some(entry => entry.id === tag))
  const reorder = useReorder(filed, (id, to) => onArrange(moveShownTag(vocabulary, filed, id, to)))
  if (tags.length === 0) return null

  const item = (tag: string) => (
    <RailItem
      on={picked.includes(tag)}
      count={counts.get(tag) ?? 0}
      dot={swatch(tag, vocabulary)}
      className="flex-1 min-w-0"
      onClick={() => onPick(tag)}
    >
      {studyTagName(tag, vocabulary)}
    </RailItem>
  )

  return (
    <RailGroup label="Tags">
      {/* one under the other on a phone too, since a drag only goes up and down */}
      <div className="flex flex-col gap-0.5 max-nav:gap-2 w-full">
        {reorder
          .arrange(filed, tag => tag)
          .map(tag => (
            <div
              key={tag}
              {...reorder.item(tag)}
              className={`flex items-center gap-1.5 nav:pl-2.5 ${reorder.dragging === tag ? LIFTED : ''}`}
            >
              <DragHandle {...reorder.handle(tag)} className="max-nav:p-3" />
              {item(tag)}
            </div>
          ))}
        {tags
          .filter(tag => !filed.includes(tag))
          .map(tag => (
            <div key={tag} className="flex">
              {item(tag)}
            </div>
          ))}
      </div>
    </RailGroup>
  )
}

/** A list under its tags, each thing once, as cards. What is drawn gets the thing and its other tags. */
export function TagSections<T>({
  items,
  tagsOf,
  vocabulary,
  children,
}: {
  items: T[]
  tagsOf: (item: T) => string[]
  vocabulary: StudyTag[]
  children: (item: T, others: string[]) => React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-7 min-w-0">
      {sectionsByTag(items, tagsOf, vocabulary).map(section => {
        const dot = swatch(section.tag, vocabulary)
        return (
          <section key={section.tag} className="flex flex-col gap-2.5">
            <h2 className="flex items-center gap-2 text-md font-semibold text-ink">
              {dot && <span aria-hidden="true" className={`w-2 h-2 rounded-full ${dot}`} />}
              {section.tag ? studyTagName(section.tag, vocabulary) : 'No tag'}
              <span className="text-sm font-normal text-ink-3">{section.items.length}</span>
            </h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {section.items.map(item => children(item, tagsOf(item).filter(tag => tag !== section.tag)))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
