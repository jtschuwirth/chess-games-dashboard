'use client'

import { Fragment } from 'react'
import Link from 'next/link'
import Button from '@/components/Button'
import { Field } from '@/components/Label'
import LinkPicker, { type PickerItem } from '@/components/LinkPicker'
import Panel from '@/components/Section'
import Icon from '@/components/ui/Icon'
import Info from '@/components/ui/Info'
import { LINK, TEXTAREA } from '@/components/ui'
import type { BookLink, BookPosition } from '@/lib/repertoire'
import type { OpeningLine, StudyRecord } from '@/types/chess'

export type LinkItems = Record<BookLink, PickerItem[]>

const LINKS: { field: BookLink; href: string; add: string; find: string; empty: string }[] = [
  { field: 'patternIds', href: '/patterns', add: 'Link a pattern', find: 'Find a pattern', empty: 'No patterns yet.' },
  { field: 'playerIds', href: '/players', add: 'Link a player', find: 'Find a player', empty: 'No players yet.' },
]

/** What is written on the position on the board, and what it points at. */
export default function RepertoirePosition({
  title,
  actions,
  position,
  comment,
  onComment,
  openings,
  studies,
  items,
  onLink,
}: {
  title: string
  actions?: React.ReactNode
  /** Absent while it is only being tried: there is nothing saved to link from. */
  position: BookPosition | undefined
  comment: string
  onComment: (comment: string) => void
  /** The saved openings the line has been through, and the studies covering them. Found, not linked. */
  openings: OpeningLine[]
  studies: StudyRecord[]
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
      {openings.length > 0 && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <dt className="text-ink-3">Opening</dt>
          <dd className="flex items-center gap-1.5 flex-wrap">
            {openings.map((opening, index) => (
              <Fragment key={opening.id}>
                {index > 0 && <Icon name="right" size="w-3 h-3" className="text-ink-3" />}
                <Link href={`/openings/${opening.id}`} className={LINK}>
                  {opening.name}
                </Link>
              </Fragment>
            ))}
          </dd>
          {studies.length > 0 && (
            <>
              <dt className="text-ink-3">{studies.length === 1 ? 'Study' : 'Studies'}</dt>
              <dd className="flex flex-col items-start gap-1 min-w-0">
                {studies.map(study => (
                  <Link key={study.id} href={`/studies/${study.id}`} title={study.description} className={LINK}>
                    {study.name}
                  </Link>
                ))}
              </dd>
            </>
          )}
        </dl>
      )}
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
        <p className="text-sm text-ink-3">Save this move to link it to a pattern or a player.</p>
      )}
    </Panel>
  )
}
