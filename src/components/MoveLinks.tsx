'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Button from '@/components/Button'
import RemovableTag from '@/components/ui/RemovableTag'
import LinkPicker, { type PickerItem } from '@/components/LinkPicker'
import { getPatterns, getStudies } from '@/lib/firestore'

export type LinkKind = 'patterns' | 'studies'
type Kind = LinkKind

/*
 * The account's patterns and studies, read only once something asks for them and shared for
 * half a minute — a review form showing three entries must not cost three reads of each
 * list, and a study written a moment ago has to be there to link.
 */
const lists = new Map<string, Promise<PickerItem[]>>()
export function itemsOf(userId: string, kind: Kind): Promise<PickerItem[]> {
  const key = `${userId}:${kind}`
  let found = lists.get(key)
  if (!found) {
    found = (
      kind === 'patterns'
        ? getPatterns(userId).then(all => all.map(p => ({ id: p.id, label: p.name })))
        : getStudies(userId).then(all => all.map(s => ({ id: s.id, label: s.name })))
    ).catch(error => {
      lists.delete(key)
      throw error
    })
    lists.set(key, found)
    setTimeout(() => lists.delete(key), 30_000)
  }
  return found
}

const TITLE: Record<Kind, string> = { patterns: 'Patterns', studies: 'Studies' }
export const LINK_HREF: Record<Kind, string> = { patterns: '/patterns/', studies: '/studies/' }

/** One folded section: the linked ones as pills, and the picker to link more. */
function Section({
  userId,
  kind,
  ids,
  startOpen,
  onChange,
}: {
  userId: string
  kind: Kind
  ids: string[]
  startOpen: boolean
  onChange: (ids: string[]) => void
}) {
  const [open, setOpen] = useState(startOpen)
  const [items, setItems] = useState<PickerItem[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!open || items) return
    let gone = false
    itemsOf(userId, kind).then(
      loaded => !gone && setItems(loaded),
      () => !gone && setError(true),
    )
    return () => {
      gone = true
    }
  }, [open, items, userId, kind])

  const toggle = (id: string) =>
    onChange(ids.includes(id) ? ids.filter(entry => entry !== id) : [...ids, id])
  const label = (id: string) => items?.find(item => item.id === id)?.label ?? 'deleted'

  return (
    <div className="flex flex-col gap-2">
      <Button
        kind="quiet"
        size="sm"
        icon={open ? 'down' : 'right'}
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        className="self-start -ml-2.5"
      >
        {TITLE[kind]}
        {ids.length > 0 && <span className="text-ink-3">{ids.length}</span>}
      </Button>
      {open &&
        (error ? (
          <p className="text-sm text-loss">Could not load your {kind}.</p>
        ) : !items ? (
          <p className="text-sm text-ink-3">Loading…</p>
        ) : (
          <div className="flex flex-col gap-2">
            {ids.length > 0 && (
              <div className="flex gap-1.5 flex-wrap">
                {ids.map(id => (
                  <RemovableTag key={id} title={`Unlink ${label(id)}`} onRemove={() => toggle(id)}>
                    <Link href={`${LINK_HREF[kind]}${id}`} className="hover:underline">
                      {label(id)}
                    </Link>
                  </RemovableTag>
                ))}
              </div>
            )}
            <LinkPicker
              items={items}
              selected={ids}
              onToggle={toggle}
              addLabel={kind === 'patterns' ? 'Link a pattern' : 'Link a study'}
              placeholder={`Find a ${kind === 'patterns' ? 'pattern' : 'study'}`}
              empty={`No ${kind} written yet.`}
            />
          </div>
        ))}
    </div>
  )
}

/**
 * The patterns and studies a move or a tag is about, by id. Both folded on a move, since
 * most link to neither.
 */
export default function MoveLinks({
  userId,
  patternIds,
  studyIds,
  startOpen = false,
  onChange,
}: {
  userId: string
  patternIds: string[]
  studyIds: string[]
  startOpen?: boolean
  onChange: (links: { patternIds?: string[]; studyIds?: string[] }) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <Section userId={userId} kind="patterns" ids={patternIds} startOpen={startOpen} onChange={ids => onChange({ patternIds: ids })} />
      <Section userId={userId} kind="studies" ids={studyIds} startOpen={startOpen} onChange={ids => onChange({ studyIds: ids })} />
    </div>
  )
}
