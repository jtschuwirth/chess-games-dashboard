'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import ReferenceFields from '@/components/ReferenceFields'
import { LINK, TEXTAREA } from '@/components/ui'
import type { PlanFocus, PlanReference } from '@/types/chess'

/** A focus as it reads: the words, then where to read for it. */
export function FocusText({ focus, books = [] }: { focus: PlanFocus; books?: PlanReference[] }) {
  return (
    <>
      {focus.text.trim() && <p className="whitespace-pre-wrap break-words">{focus.text.trim()}</p>}
      {(focus.references ?? [])
        .filter(ref => ref.title.trim())
        .map((ref, index) => {
          // a chapter with no address of its own opens the plan's book
          const url = ref.url?.trim() || books.find(book => book.title.trim() === ref.title.trim())?.url?.trim()
          return (
            <p key={index} className="text-sm break-words">
              {url ? (
                <a href={url} target="_blank" rel="noreferrer" className={LINK}>
                  {ref.title}
                </a>
              ) : (
                <span className="text-ink">{ref.title}</span>
              )}
              {ref.note?.trim() && <span className="text-ink-2">, {ref.note.trim()}</span>}
            </p>
          )
        })}
    </>
  )
}

/** What a sprint or a week is about and what to read for it, written in place and saved with the plan. */
export default function PlanFocusNote({
  of,
  value = { text: '' },
  books = [],
  onChange,
}: {
  /** `sprint 1` or `this week`. */
  of: string
  value?: PlanFocus
  /** The plan's own books, each a press to add. */
  books?: PlanReference[]
  onChange: (value: PlanFocus) => void
}) {
  const [editing, setEditing] = useState(false)
  const name = `Focus of ${of}`
  const references = value.references ?? []
  const add = (title: string) => onChange({ ...value, references: [...references, { title }] })

  if (editing) {
    return (
      <div className="flex flex-col gap-3">
        <textarea
          autoFocus
          aria-label={name}
          value={value.text}
          onChange={event => onChange({ ...value, text: event.target.value })}
          rows={3}
          placeholder={name}
          className={TEXTAREA}
        />
        {references.map((ref, index) => (
          <ReferenceFields
            key={index}
            value={ref}
            noteLabel="Chapter or pages"
            notePlaceholder="Chapter 4"
            onChange={next => onChange({ ...value, references: references.map((one, i) => (i === index ? next : one)) })}
            onRemove={() => onChange({ ...value, references: references.filter((_, i) => i !== index) })}
          />
        ))}
        <div className="flex gap-2 flex-wrap">
          {books
            .filter(book => book.title.trim())
            .map((book, index) => (
              <Button key={index} kind="default" size="sm" icon="plus" onClick={() => add(book.title)}>
                {book.title}
              </Button>
            ))}
          <Button kind="default" size="sm" icon="plus" onClick={() => add('')}>
            Another reference
          </Button>
          <Button kind="quiet" size="sm" icon="check" className="ml-auto" onClick={() => setEditing(false)}>
            Done
          </Button>
        </div>
      </div>
    )
  }

  if (!value.text.trim() && !references.some(ref => ref.title.trim())) {
    return (
      <Button kind="quiet" size="sm" icon="plus" className="self-start -ml-2.5" onClick={() => setEditing(true)}>
        {name}
      </Button>
    )
  }

  return (
    <div className="flex items-start gap-2">
      <div className="flex-1 min-w-0 text-ink">
        <div className="text-sm text-ink-3">{name}</div>
        <FocusText focus={value} books={books} />
      </div>
      <Button
        kind="quiet"
        size="sm"
        icon="edit"
        title={`Edit the focus of ${of}`}
        aria-label={`Edit the focus of ${of}`}
        onClick={() => setEditing(true)}
      />
    </div>
  )
}
