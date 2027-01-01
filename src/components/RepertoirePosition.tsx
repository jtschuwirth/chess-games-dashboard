'use client'

import Link from 'next/link'
import Button from '@/components/Button'
import { Field } from '@/components/Label'
import LinkPicker, { type PickerItem } from '@/components/LinkPicker'
import Panel from '@/components/Section'
import Info from '@/components/ui/Info'
import { LINK, TEXTAREA } from '@/components/ui'
import type { BookLink, BookPosition } from '@/lib/repertoire'

export type LinkItems = Record<BookLink, PickerItem[]>

const LINKS: { field: BookLink; href: string; add: string; find: string; empty: string }[] = [
  { field: 'openingIds', href: '/openings', add: 'Link an opening', find: 'Find an opening', empty: 'No openings saved yet.' },
  { field: 'studyIds', href: '/studies', add: 'Link a study', find: 'Find a study', empty: 'No studies yet.' },
  { field: 'playerIds', href: '/players', add: 'Link a player', find: 'Find a player', empty: 'No players yet.' },
]

/** What is written on the position on the board, and what it points at. */
export default function RepertoirePosition({
  title,
  actions,
  position,
  comment,
  onComment,
  items,
  onLink,
}: {
  title: string
  actions?: React.ReactNode
  /** Absent while it is only being tried: there is nothing saved to link from. */
  position: BookPosition | undefined
  comment: string
  onComment: (comment: string) => void
  items: LinkItems
  onLink: (field: BookLink, id: string) => void
}) {
  return (
    <Panel
      title={
        <>
          {title}
          <Info label="How to draw on the board">
            Right-click a square to circle it, or drag with the right button for an arrow. Drawing it again takes it
            off. Hold Shift for red, Alt for blue, and both for yellow. Drawings are saved with the comment.
          </Info>
        </>
      }
      actions={actions}
    >
      <Field label="Comment">
        <textarea
          value={comment}
          onChange={event => onComment(event.target.value)}
          rows={3}
          placeholder="The idea, what to watch for"
          className={TEXTAREA}
        />
      </Field>
      {position ? (
        <div className="flex flex-col gap-2">
          {LINKS.flatMap(({ field, href }) =>
            items[field]
              .filter(item => position[field]?.includes(item.id))
              .map(item => (
                <span key={item.id} className="flex items-center gap-2 text-sm min-w-0">
                  <Link href={`${href}/${item.id}`} className={`${LINK} truncate`}>
                    {item.label}
                  </Link>
                  <Button
                    kind="quiet"
                    size="sm"
                    icon="close"
                    aria-label={`Unlink ${item.label}`}
                    title="Unlink"
                    onClick={() => onLink(field, item.id)}
                  />
                </span>
              )),
          )}
          <div className="flex gap-2 flex-wrap items-start">
            {LINKS.map(({ field, add, find, empty }) => (
              <LinkPicker
                key={field}
                items={items[field]}
                selected={position[field] ?? []}
                onToggle={id => onLink(field, id)}
                addLabel={add}
                placeholder={find}
                empty={empty}
              />
            ))}
          </div>
        </div>
      ) : (
        <p className="text-sm text-ink-3">Save this move to link it to an opening, a study or a player.</p>
      )}
    </Panel>
  )
}
