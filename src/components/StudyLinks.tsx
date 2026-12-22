'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import { Field } from '@/components/Label'
import { INPUT, LINK } from '@/components/ui'
import Icon from '@/components/ui/Icon'
import { lichessEmbed, linkHost } from '@/lib/study'
import type { StudyLink, StudyLinkSectionId } from '@/types/chess'

/**
 * One links section of a study — the line studies, or the references.
 *
 * **References are cards; line studies are boards.** A reference is a video or an
 * article: something you go away and read, which an iframe would only take over the page
 * to show you. A line study is the opposite — it is the moves themselves, and the whole
 * reason for pointing at it from here is to play through a variation without leaving the
 * page you are writing on. So that one is embedded, and `embed` is what says which kind
 * of section this is.
 *
 * Not every line study can be: lichess embeds a *chapter*, so a URL naming only the
 * study has nothing to render and falls back to a card. Both can be in one section at
 * once, which is why the boards and the cards are drawn as two lists rather than one.
 *
 * It is handed the study's *whole* list and told which section is its own, rather than a
 * ready-made subset. A subset handed back through `onChange` would be the new value of
 * the whole field, so every edit here would drop the other section's links.
 */
export default function StudyLinks({
  links,
  section,
  editing,
  hint,
  placeholder = 'https://',
  embed = false,
  onChange,
}: {
  /** Every link in the study. This panel shows and edits the ones in `section`. */
  links: StudyLink[]
  section: StudyLinkSectionId
  editing: boolean
  hint: string
  /** What a URL here tends to look like. The section's own prompt, not a rule. */
  placeholder?: string
  /** Whether a link that can be put on a board should be, rather than listed. */
  embed?: boolean
  onChange: (next: StudyLink[]) => void
}) {
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')

  /** This section's links, each carrying where it sits in the stored array. */
  const mine = links
    .map((link, index) => ({ link, index }))
    .filter(entry => entry.link.section === section)

  /** The ones that can go on a board here, and the ones that stay a card. */
  const boards = embed
    ? mine.flatMap(entry => {
        const src = lichessEmbed(entry.link.url)
        return src ? [{ ...entry, src }] : []
      })
    : []
  const cards = mine.filter(entry => !boards.some(board => board.index === entry.index))

  function add() {
    if (url.trim().length === 0) return
    onChange([
      ...links,
      { url: url.trim(), title: title.trim() || linkHost(url.trim()), section },
    ])
    setUrl('')
    setTitle('')
  }

  if (!editing && mine.length === 0) return <p className="text-sm text-ink-3">{hint}</p>

  const drop = (index: number) =>
    editing && (
      <Button
        kind="quiet"
        icon="trash"
        onClick={() => onChange(links.filter((_, at) => at !== index))}
        title="Remove this link"
        aria-label="Remove this link"
      />
    )

  return (
    <div className="flex flex-col gap-4">
      {boards.map(({ link, index, src }) => (
        <div key={`${link.url}-${index}`} className="flex flex-col gap-2">
          <div className="flex items-center gap-2 justify-between">
            <a href={link.url} target="_blank" rel="noopener noreferrer" className={`${LINK} min-w-0`}>
              {link.title}
            </a>
            {drop(index)}
          </div>
          {/* lazy, since each one is a whole lichess board; a fixed height, because a wider
              panel only widens the text beside its board */}
          <iframe
            src={src}
            title={link.title}
            loading="lazy"
            className="w-full h-[26rem] sm:h-[24rem] rounded-control border border-line bg-inset"
          />
        </div>
      ))}

      {cards.length > 0 && (
        <ul
          className={
            editing
              ? 'divide-y divide-line'
              : 'bg-surface border border-line rounded-card divide-y divide-line overflow-hidden'
          }
        >
          {cards.map(({ link, index }) => (
            <li key={`${link.url}-${index}`} className={`flex items-center gap-3 py-3 ${editing ? '' : 'px-4 nav:px-5'}`}>
              <span className="text-ink-3">
                <Icon name="external" />
              </span>
              <a href={link.url} target="_blank" rel="noopener noreferrer" className="group flex-1 min-w-0">
                <span className="block font-medium text-ink group-hover:underline break-words">{link.title}</span>
                <span className="block text-sm text-ink-3 truncate">{linkHost(link.url)}</span>
              </a>
              {drop(index)}
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <div className="flex flex-wrap gap-3 items-end">
          <Field label="Link" className="flex-1 basis-56">
            <input
              value={url}
              onChange={event => setUrl(event.target.value)}
              onKeyDown={event => event.key === 'Enter' && add()}
              placeholder={placeholder}
              className={INPUT}
            />
          </Field>
          <Field label="What it is" className="flex-1 basis-40">
            <input
              value={title}
              onChange={event => setTitle(event.target.value)}
              onKeyDown={event => event.key === 'Enter' && add()}
              className={INPUT}
            />
          </Field>
          <Button kind="default" onClick={add} disabled={url.trim().length === 0}>
            Add link
          </Button>
        </div>
      )}
    </div>
  )
}
