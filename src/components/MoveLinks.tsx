'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import LinkPicker, { type PickerItem } from '@/components/LinkPicker'
import { getPatterns, getStudies } from '@/lib/firestore'

type Kind = 'patterns' | 'studies'

/*
 * The account's patterns and studies, read once per page load and only once a section is
 * opened — a review form showing three entries must not cost three reads of each list.
 */
const lists = new Map<string, Promise<PickerItem[]>>()
function itemsOf(userId: string, kind: Kind): Promise<PickerItem[]> {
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
  }
  return found
}

const TITLE: Record<Kind, string> = { patterns: 'Patterns', studies: 'Studies' }
const HREF: Record<Kind, string> = { patterns: '/patterns/', studies: '/studies/' }

/** One folded section: the linked ones as pills, and the picker to link more. */
function Section({
  userId,
  kind,
  ids,
  onChange,
}: {
  userId: string
  kind: Kind
  ids: string[]
  onChange: (ids: string[]) => void
}) {
  const [open, setOpen] = useState(false)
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
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        className="self-start text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
      >
        {open ? '▾' : '▸'} {TITLE[kind]}
        {ids.length > 0 && <span className="text-zinc-400"> · {ids.length}</span>}
      </button>
      {open &&
        (error ? (
          <p className="text-xs text-red-400">Could not load your {kind}.</p>
        ) : !items ? (
          <p className="text-xs text-zinc-600">Loading…</p>
        ) : (
          <div className="flex flex-col gap-2 pl-3">
            {ids.length > 0 && (
              <div className="flex gap-1.5 flex-wrap">
                {ids.map(id => (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 px-2.5 py-0.5 text-xs text-zinc-200"
                  >
                    <Link href={`${HREF[kind]}${id}`} className="hover:underline">
                      {label(id)}
                    </Link>
                    <button
                      type="button"
                      onClick={() => toggle(id)}
                      aria-label={`Unlink ${label(id)}`}
                      className="text-zinc-500 hover:text-red-400"
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}
            <LinkPicker
              items={items}
              selected={ids}
              onToggle={toggle}
              addLabel={kind === 'patterns' ? '+ Link a pattern' : '+ Link a study'}
              placeholder={`Find a ${kind === 'patterns' ? 'pattern' : 'study'}`}
              empty={`No ${kind} written yet.`}
            />
          </div>
        ))}
    </div>
  )
}

/**
 * The patterns and studies a move is about, by id — not tags, which are the words the
 * Mistake database counts. Both folded, since most moves link to neither.
 */
export default function MoveLinks({
  userId,
  patternIds,
  studyIds,
  onChange,
}: {
  userId: string
  patternIds: string[]
  studyIds: string[]
  onChange: (links: { patternIds?: string[]; studyIds?: string[] }) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <Section userId={userId} kind="patterns" ids={patternIds} onChange={ids => onChange({ patternIds: ids })} />
      <Section userId={userId} kind="studies" ids={studyIds} onChange={ids => onChange({ studyIds: ids })} />
    </div>
  )
}
