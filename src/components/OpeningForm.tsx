'use client'

import { useMemo, useState } from 'react'
import {
  MAX_OPENING_PLY,
  canNest,
  formatMoves,
  isParentLine,
  parseOpening,
  openingLabel,
} from '@/lib/opening'
import { COLOR_LABEL, type NewOpeningLine, type OpeningColor, type OpeningLine } from '@/types/chess'
import Button from '@/components/Button'
import FormDialog from '@/components/FormDialog'
import { Field, Label } from '@/components/Label'
import VocabularyChips from '@/components/VocabularyChips'
import { INPUT, TEXTAREA } from '@/components/ui'
import Segmented from '@/components/ui/Segmented'
import type { StudyTag } from '@/lib/study-tags'

export default function OpeningForm({
  initial,
  startWith,
  others,
  onSubmit,
  onClose,
  vocabulary,
}: {
  /** The line being edited, or null when adding a new one. */
  initial: OpeningLine | null
  /** The line a new one continues: its moves and colour are filled in. */
  startWith?: OpeningLine
  /** Every other saved line, used to show which variation this one sits under. */
  others: OpeningLine[]
  onSubmit: (opening: NewOpeningLine) => Promise<void>
  onClose: () => void
  /** The opening tag vocabulary, kept at `/tags`. */
  vocabulary: StudyTag[]
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [pgn, setPgn] = useState(initial?.pgn ?? (startWith ? `${formatMoves(startWith.moves)} ` : ''))
  const [color, setColor] = useState<OpeningColor>(initial?.color ?? startWith?.color ?? 'any')
  const [tags, setTags] = useState<string[]>(initial?.tags ?? [])
  /** The other ways in, as the text of each — parsed the same way the main line is. */
  const [altPgns, setAltPgns] = useState<string[]>(
    () => initial?.alts?.map(alt => alt.pgn || formatMoves(alt.moves)) ?? [],
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const read = (text: string) => {
    if (!text.trim()) return null
    try {
      return { ok: true as const, value: parseOpening(text) }
    } catch (caught) {
      return { ok: false as const, message: (caught as Error).message }
    }
  }

  const parsed = useMemo(() => read(pgn), [pgn])

  /**
   * Each other way in, with what is wrong with it.
   *
   * Two complaints rather than one, the exercise card's rule: a line that will not parse
   * is a different problem from one that parses and says nothing new, and rolling them
   * into a single message sends you to the box you did not touch.
   */
  const alts = useMemo(() => {
    const seen = new Set(parsed?.ok ? [parsed.value.positionKey] : [])

    return altPgns.map(text => {
      const entry = read(text)
      if (!entry?.ok) return { text, parsed: entry, duplicate: false, claimedBy: null }

      const key = entry.value.positionKey
      const duplicate = seen.has(key)
      seen.add(key)

      // a position another line already claims will put the same game in two rows of the
      // dashboard's breakdown, so it is said here rather than discovered in the totals
      const claimedBy = others.find(other => other.keys.includes(key)) ?? null

      return { text, parsed: entry, duplicate, claimedBy }
    })
  }, [altPgns, parsed, others])

  /**
   * Where this line will be filed. `blocked` is a line it continues but cannot join
   * because that repertoire is saved for the other colour.
   */
  const nesting = useMemo(() => {
    if (!parsed?.ok) return null

    const continues = others
      .filter(other => isParentLine(other.moves, parsed.value.moves))
      .sort((a, b) => b.ply - a.ply)

    return {
      parent: continues.find(other => canNest(other, { color })) ?? null,
      blocked: continues.find(other => !canNest(other, { color })) ?? null,
    }
  }, [parsed, others, color])

  const canSave = Boolean(name.trim()) && parsed?.ok === true && !saving

  async function handleSubmit() {
    if (!parsed?.ok) return
    setSaving(true)
    setError(null)
    try {
      await onSubmit({
        name: name.trim(),
        pgn: pgn.trim(),
        moves: parsed.value.moves,
        positionKey: parsed.value.positionKey,
        ply: parsed.value.ply,
        color,
        tags,
        // a way in that will not parse, or that reaches the main line's own position, is
        // dropped rather than stored — the same bargain an empty exercise makes
        alts: alts.flatMap(alt =>
          alt.parsed?.ok && !alt.duplicate ? [{ pgn: alt.text.trim(), ...alt.parsed.value }] : [],
        ),
      })
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save that opening.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      title={initial ? `Edit ${initial.name}` : 'Add a line'}
      submit={initial ? 'Save changes' : 'Save line'}
      busy={saving}
      disabled={!canSave}
      error={error}
      width="36rem"
      onSubmit={handleSubmit}
    >
      <Field label="Name">
        <input
          data-autofocus
          value={name}
          onChange={event => setName(event.target.value)}
          placeholder="Advance Variation"
          className={INPUT}
        />
      </Field>

      <Field
        label="Moves"
        error={parsed && !parsed.ok ? parsed.message : null}
        hint="A line that continues another saved line is filed under it."
      >
        <textarea
          value={pgn}
          onChange={event => setPgn(event.target.value)}
          rows={3}
          placeholder="1. e4 c6 2. d4 d5 3. e5"
          className={TEXTAREA}
        />
      </Field>

      {parsed?.ok && (
        <div className="-mt-2 text-sm text-ink-2 flex flex-col gap-1">
          <span>
            {parsed.value.ply} half-moves,{' '}
            {nesting?.parent ? `filed under ${openingLabel(nesting.parent)}` : 'an opening of its own'}
          </span>
          {!nesting?.parent && nesting?.blocked && (
            <span className="text-mistake">
              It continues {openingLabel(nesting.blocked)}, which is saved for the other colour. Pick that colour below to
              file it there.
            </span>
          )}
          {parsed.value.ply > MAX_OPENING_PLY && (
            <span className="text-mistake">
              Games are only searched {MAX_OPENING_PLY} half-moves deep, so this line will never match.
            </span>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <Label>Count games played as</Label>
        <Segmented
          label="Count games played as"
          value={color}
          onChange={setColor}
          options={(['any', 'white', 'black'] as OpeningColor[]).map(value => ({
            value,
            label: value === 'any' ? 'Both' : COLOR_LABEL[value],
          }))}
        />
      </div>

      {/*
        Other move orders reaching the same idea. They widen what counts as having reached
        this opening and change nothing else: the main line above still decides the tree.
      */}
      <div className="flex flex-col gap-2">
        <Label hint="Games that reach any of them count as this line.">Other move orders</Label>
        {alts.map((alt, index) => (
          <div key={index} className="flex flex-col gap-1">
            <div className="flex items-start gap-1">
              <textarea
                value={alt.text}
                onChange={event =>
                  setAltPgns(current => current.map((entry, at) => (at === index ? event.target.value : entry)))
                }
                rows={2}
                aria-label={`Other move order ${index + 1}`}
                placeholder="1. d4 d5 2. c4 c6 3. e4 dxe4 4. Nc3"
                className={TEXTAREA}
              />
              <Button
                kind="quiet"
                icon="trash"
                aria-label="Remove this move order"
                title="Remove this move order"
                onClick={() => setAltPgns(current => current.filter((_, at) => at !== index))}
              />
            </div>
            {alt.parsed && !alt.parsed.ok && <p className="text-sm text-loss">{alt.parsed.message}</p>}
            {alt.parsed?.ok && alt.duplicate && (
              <p className="text-sm text-mistake">It reaches the same position as a line above, so it adds nothing.</p>
            )}
            {alt.parsed?.ok && !alt.duplicate && alt.claimedBy && (
              <p className="text-sm text-mistake">
                {openingLabel(alt.claimedBy)} already has that position, so a game reaching it counts under both.
              </p>
            )}
          </div>
        ))}
        <Button kind="quiet" size="sm" icon="plus" className="self-start -ml-2.5" onClick={() => setAltPgns(current => [...current, ''])}>
          Add a move order
        </Button>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>Tags</Label>
        <VocabularyChips tags={tags} vocabulary={vocabulary} kind="openings" onChange={setTags} />
      </div>
    </FormDialog>
  )
}
