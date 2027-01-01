'use client'

import { useMemo, useState } from 'react'
import FormDialog from '@/components/FormDialog'
import { Field } from '@/components/Label'
import { errorText } from '@/components/PageShell'
import { TEXTAREA } from '@/components/ui'
import Segmented from '@/components/ui/Segmented'
import { addTree, countMoves, readPgn, type Repertoire } from '@/lib/repertoire'
import type { MoveTree } from '@/lib/movetree'
import { COLOR_LABEL, type Color } from '@/types/chess'

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** A PGN read into one of the two repertoires: what it would add is said before it is added. */
export default function RepertoirePaste({
  initial,
  repertoire,
  onClose,
  onImport,
}: {
  initial: Color
  repertoire: Repertoire
  onClose: () => void
  onImport: (color: Color, trees: MoveTree[]) => Promise<void>
}) {
  const [color, setColor] = useState(initial)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const read = useMemo(() => readPgn(text), [text])
  const added = useMemo(
    () => countMoves(read.trees.reduce(addTree, repertoire[color])) - countMoves(repertoire[color]),
    [read, repertoire, color],
  )

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      await onImport(color, read.trees)
      onClose()
    } catch (caught) {
      setError(errorText(caught, 'Could not save these lines.'))
      setBusy(false)
    }
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      title="Paste a PGN"
      submit={`Add to ${COLOR_LABEL[color]}`}
      width="38rem"
      busy={busy}
      disabled={read.trees.length === 0}
      error={error}
      onSubmit={submit}
    >
      <Segmented
        label="Which repertoire"
        value={color}
        onChange={setColor}
        options={(['white', 'black'] as const).map(value => ({ value, label: COLOR_LABEL[value] }))}
      />
      <Field label="PGN" hint="A line, a game or a whole study. Variations and comments come with it.">
        <textarea
          data-autofocus
          value={text}
          onChange={event => setText(event.target.value)}
          rows={9}
          placeholder="1.e4 c6 2.d4 d5 (2...g6 3.Nc3) 3.e5 Bf5"
          className={TEXTAREA}
        />
      </Field>
      {text.trim() && (
        <div role="status" className="flex flex-col gap-1 text-sm">
          <p className="text-ink">
            {read.trees.length === 0
              ? 'No moves could be read from this.'
              : added === 0
                ? `Every move is in your ${COLOR_LABEL[color]} repertoire already. New comments are still added.`
                : `${plural(added, 'new move')} for ${COLOR_LABEL[color]}, from ${plural(read.trees.length, 'line')}.`}
          </p>
          {read.bad.length > 0 && (
            <p className="text-mistake">
              Could not be played, so each line stops there: {read.bad.slice(0, 5).join(', ')}
              {read.bad.length > 5 && ` and ${read.bad.length - 5} more`}.
            </p>
          )}
          {read.setUp > 0 && (
            <p className="text-mistake">
              {plural(read.setUp, 'chapter')} left out, for starting from a set-up position.
            </p>
          )}
        </div>
      )}
    </FormDialog>
  )
}
