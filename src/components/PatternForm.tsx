'use client'

import { useMemo, useState } from 'react'
import DrillGoalRow from '@/components/DrillGoalRow'
import LineEditor from '@/components/LineEditor'
import { buildOpeningTree, openingLabel, type OpeningNode } from '@/lib/opening'
import {
  ESSENTIALS_SECTIONS,
  essentialsHaveContent,
  emptyEssentials,
  emptyLine,
  emptyPositionLine,
  fenIsValid,
  newPoint,
  lineHasContent,
  withDrillGoal,
} from '@/lib/pattern'
import type { StudyTag } from '@/lib/study-tags'
import type {
  EssentialsPoint,
  NewPattern,
  OpeningLine,
  PatternEssentials,
  PatternLine,
} from '@/types/chess'
import { INPUT, TEXTAREA } from '@/components/ui'
import Button from '@/components/Button'
import { Field, Label } from '@/components/Label'
import Panel from '@/components/Section'
import Search from '@/components/ui/Search'
import Segmented from '@/components/ui/Segmented'
import { Notice } from '@/components/ui/States'
import VocabularyChips from '@/components/VocabularyChips'



/**
 * Every saved opening in tree order, each knowing what it hangs under.
 *
 * `flattenTree` gives the order and the depth but drops the trail, and the trail is the
 * part that matters here: filtering has to be able to keep a match's ancestors on screen,
 * or "Exchange variation" appears four times with nothing to tell them apart.
 */
function rowsWithTrail(
  nodes: OpeningNode[],
  trail: string[] = [],
): { node: OpeningNode; trail: string[] }[] {
  return nodes.flatMap(node => [
    { node, trail },
    ...rowsWithTrail(node.children, [...trail, node.opening.id]),
  ])
}

/** A new example is drilled to what the one before it is, until you say otherwise. */
function likeLast(examples: PatternLine[], line: PatternLine): PatternLine {
  const drill = examples.at(-1)?.drill
  return drill ? { ...line, drill } : line
}

/** Past this many, scanning the list beats scrolling it. */
const FILTER_THRESHOLD = 8

/**
 * Picking the openings a pattern turns up in.
 *
 * A flat row of chips was wrong in a way that only shows with real data: half a
 * repertoire's lines are called "Exchange variation", and in a flat list they are four
 * identical chips. Nesting them under the line they branch from is the only thing that
 * tells them apart, so this keeps the same tree the dashboard and the openings page use —
 * one ordering of a repertoire, everywhere.
 */
function OpeningPicker({
  openings,
  selected,
  onToggle,
}: {
  openings: OpeningLine[]
  selected: string[]
  onToggle: (id: string) => void
}) {
  const [filter, setFilter] = useState('')

  const rows = useMemo(() => rowsWithTrail(buildOpeningTree(openings)), [openings])

  const shown = useMemo(() => {
    const needle = filter.trim().toLowerCase()
    if (needle.length === 0) return rows

    // A match keeps its whole trail, so you can still see what it branches from.
    const keep = new Set<string>()
    for (const row of rows) {
      if (!openingLabel(row.node.opening).toLowerCase().includes(needle)) continue
      keep.add(row.node.opening.id)
      for (const id of row.trail) keep.add(id)
    }
    return rows.filter(row => keep.has(row.node.opening.id))
  }, [rows, filter])

  return (
    <div className="flex flex-col gap-1.5">
      {openings.length > FILTER_THRESHOLD && (
        <Search value={filter} onChange={setFilter} placeholder="Search openings" />
      )}

      <div className="max-h-56 overflow-y-auto border border-line rounded-control divide-y divide-line">
        {shown.length === 0 ? (
          <p className="px-3 py-2 text-sm text-ink-3">Nothing matches that.</p>
        ) : (
          shown.map(({ node }) => (
            <label
              key={node.opening.id}
              className="flex items-center gap-2.5 px-3 py-2 text-sm text-ink-2 cursor-pointer hover:bg-raised"
            >
              <input
                type="checkbox"
                checked={selected.includes(node.opening.id)}
                onChange={() => onToggle(node.opening.id)}
                className="accent-you shrink-0"
              />
              <span className="min-w-0 truncate" style={{ paddingLeft: node.depth * 14 }}>
                {openingLabel(node.opening)}
              </span>
            </label>
          ))
        )}
      </div>
    </div>
  )
}

/**
 * Writing up one pattern. The name is also the review tag, which is why it is asked for
 * first and why the form says so: it is the string you will be picking off a list months
 * from now with the game in front of you, not a title.
 */
export default function PatternForm({
  initial,
  openings,
  vocabulary,
  busy,
  onSubmit,
  onCancel,
}: {
  initial?: NewPattern
  openings: OpeningLine[]
  /** The pattern tags you keep at `/patterns/tags`. */
  vocabulary: StudyTag[]
  busy?: boolean
  onSubmit: (pattern: NewPattern) => Promise<void> | void
  onCancel?: () => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [tags, setTags] = useState<string[]>(initial?.tags ?? [])
  const [essentials, setEssentials] = useState<PatternEssentials>(
    initial?.essentials ?? emptyEssentials(),
  )
  const [conditions, setConditions] = useState((initial?.conditions ?? []).join('\n'))
  // always one editor on screen: a pattern with nothing in it is still being written
  const [examples, setExamples] = useState<PatternLine[]>(
    initial?.examples?.length ? initial.examples : [emptyLine()],
  )
  const [openingIds, setOpeningIds] = useState<string[]>(initial?.openingIds ?? [])
  /** Whether the opening picker is open. Decided once, from what is already linked. */
  const [linking, setLinking] = useState(() => (initial?.openingIds ?? []).length > 0)
  const [error, setError] = useState<string | null>(null)
  /*
   * How this one is described: a couple of conditions, or the method in full.
   *
   * One or the other, because they answer the same question at two depths and a form
   * offering both is a form with one of them left empty — which is what it looked like.
   * Decided once, in a lazy initialiser, from what is already written: deriving it every
   * render would switch the editor out from under you as you cleared the last point.
   */
  const [detailed, setDetailed] = useState(() =>
    essentialsHaveContent(initial?.essentials ?? emptyEssentials()),
  )

  async function submit() {
    const trimmed = name.trim()
    if (trimmed.length === 0) {
      setError('Give it a name.')
      return
    }

    setError(null)
    const next: NewPattern = {
      name: trimmed,
      tags,
      conditions: conditions
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0),
      // an example you started and left blank is not worth storing
      examples: examples.filter(lineHasContent),
      openingIds,
      createdAt: initial?.createdAt ?? Date.now(),
    }

    // `patternBody` strips and checks all of this again on the way to Firestore; set
    // here only what this write-up actually has, so nothing carries an undefined field
    if (essentialsHaveContent(essentials)) next.essentials = essentials

    await onSubmit(next)
  }

  /**
   * Asking for a position swaps out the empty example the form starts with.
   *
   * The form always shows one card so there is something to write in, and that card is
   * a game. Appending a position under it leaves an untouched game card in the way that
   * you then have to Remove — and it is dropped on save regardless, so it was never
   * anything but clutter. Only the position button does this: swapping an empty game
   * for another empty game is a press that appears to do nothing.
   */
  function addPosition() {
    setExamples(prev => {
      const next = likeLast(prev, emptyPositionLine())
      return prev.length === 1 && !lineHasContent(prev[0]) ? [next] : [...prev, next]
    })
  }

  /**
   * One of the method's four lists, edited a point at a time.
   *
   * A row each rather than one textarea of lines, because a point now has an id and
   * a drill record keyed to it: re-deriving the list from text on every keystroke
   * would mint a new id the moment you fixed a typo in a point, and take whatever you
   * had learned about it along with the old id.
   *
   * The cost is bulk entry, which `setPointText` buys back: text arriving with
   * newlines in it, which is what pasting a list does, splits into a row each.
   */
  function setPoints(key: keyof PatternEssentials, next: EssentialsPoint[]) {
    setEssentials(current => ({ ...current, [key]: next }))
  }

  function setPointText(key: keyof PatternEssentials, index: number, text: string) {
    const lines = text.split('\n')
    setEssentials(current => {
      const points = current[key]
      const replacement =
        lines.length === 1
          ? [{ ...points[index], text }]
          : // a pasted list: the row keeps its id and the rest arrive as new points
            lines.map((line, at) =>
              at === 0 ? { ...points[index], text: line } : newPoint(line),
            )
      return {
        ...current,
        [key]: [...points.slice(0, index), ...replacement, ...points.slice(index + 1)],
      }
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel>
        <Field label="Name" error={error}>
          <input
            data-autofocus
            value={name}
            onChange={event => setName(event.target.value)}
            placeholder="Accelerated fianchetto"
            className={INPUT}
          />
        </Field>

        <div className="flex flex-col gap-1.5">
          <Label>Tags</Label>
          <VocabularyChips tags={tags} vocabulary={vocabulary} kind="patterns" onChange={setTags} />
        </div>

        {/* folded: the list is every line you have saved, and most patterns are tied to none */}
        {openings.length > 0 &&
          (linking ? (
            <div className="flex flex-col gap-1.5">
              <Label>Openings it turns up in</Label>
              <OpeningPicker
                openings={openings}
                selected={openingIds}
                onToggle={id =>
                  setOpeningIds(prev => (prev.includes(id) ? prev.filter(entry => entry !== id) : [...prev, id]))
                }
              />
            </div>
          ) : (
            <Button kind="default" icon="plus" className="self-start" onClick={() => setLinking(true)}>
              Link an opening
            </Button>
          ))}
      </Panel>

      <Panel
        title="How it works"
        actions={
          <Segmented
            label="How it is described"
            options={[
              { value: false, label: 'When it applies' },
              { value: true, label: 'Four questions' },
            ]}
            value={detailed}
            onChange={setDetailed}
          />
        }
      >
        {/* switching deletes nothing, and says so */}
        {detailed && conditions.trim().length > 0 && (
          <Notice>What you wrote under When it applies is kept, but not shown while the questions are answered.</Notice>
        )}
        {!detailed && essentialsHaveContent(essentials) && (
          <Notice>Your answers to the four questions are kept, and are what the page shows while they are there.</Notice>
        )}

        {detailed ? (
          ESSENTIALS_SECTIONS.map(section => {
            const points = essentials[section.key]
            // only the two halves of question 3 describe a changed board, which is what the drill asks about
            const testable = section.tone !== 'neutral'
            const patch = (index: number, field: 'why' | 'fen', value: string | null) =>
              setPoints(
                section.key,
                points.map((entry, at) => (at === index ? withField(entry, field, value) : entry)),
              )

            return (
              <div key={section.key} className="flex flex-col gap-2 border-t border-line pt-4 first:border-t-0 first:pt-0">
                <Label hint={section.hint}>{section.short}</Label>
                {points.map((point, index) => (
                  <PointRow
                    key={point.id}
                    point={point}
                    asks={testable ? section.asks : undefined}
                    onText={text => setPointText(section.key, index, text)}
                    onWhy={why => patch(index, 'why', why)}
                    onFen={fen => patch(index, 'fen', fen)}
                    onRemove={() =>
                      setPoints(
                        section.key,
                        points.filter((_, at) => at !== index),
                      )
                    }
                  />
                ))}
                <Button
                  kind="default"
                  size="sm"
                  icon="plus"
                  className="self-start"
                  onClick={() => setPoints(section.key, [...points, newPoint()])}
                >
                  Add a point
                </Button>
              </div>
            )
          })
        ) : (
          <Field label="When it applies" hint="One condition per line.">
            <textarea
              value={conditions}
              onChange={event => setConditions(event.target.value)}
              rows={3}
              placeholder={'A piece on c4 or c5 to kick\nMy bishop still at home on f8'}
              className={TEXTAREA}
            />
          </Field>
        )}
      </Panel>

      {/* nothing in this list is the main line: the first is first only because it was added first */}
      {examples.map((example, index) => (
        <Panel
          key={index}
          title={`Example ${index + 1}`}
          actions={
            <DrillGoalRow
              inline
              label="Drill"
              value={example.drill}
              onChange={drill => setExamples(prev => withDrillGoal(prev, index, drill))}
            />
          }
        >
          <LineEditor
            line={example}
            titlePlaceholder={`Example ${index + 1}`}
            onChange={next => setExamples(prev => prev.map((e, i) => (i === index ? next : e)))}
            onRemove={
              examples.length > 1 ? () => setExamples(prev => prev.filter((_, i) => i !== index)) : undefined
            }
          />
        </Panel>
      ))}
      <div className="flex items-center gap-2 flex-wrap">
        <Button kind="default" icon="plus" onClick={() => setExamples(prev => [...prev, likeLast(prev, emptyLine())])}>
          Add a game
        </Button>
        <Button kind="default" icon="plus" onClick={addPosition} title="Start from a FEN and play the moves on top of it">
          Add a position
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <Button onClick={submit} busy={busy}>
          {initial ? 'Save changes' : 'Create pattern'}
        </Button>
        {onCancel && (
          <Button kind="quiet" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  )
}

/**
 * An optional field set to a value, or taken off the point entirely.
 *
 * Never assigned `undefined`, which Firestore refuses for the whole document rather
 * than for the field — the rule `patternBody` enforces on the way out, kept here too so
 * the form never holds a shape the writer would have to clean up after it.
 */
function withField(
  point: EssentialsPoint,
  field: 'why' | 'fen',
  value: string | null,
): EssentialsPoint {
  const next: EssentialsPoint = { id: point.id, text: point.text }
  if (point.why) next.why = point.why
  if (point.fen) next.fen = point.fen

  if (value) next[field] = value
  else delete next[field]
  return next
}

/**
 * One answer to one of the method's questions.
 *
 * For 3a and 3b it carries two more things, and both are what make it drillable. The
 * **position** is the board with that change made — "Black has an f6 Knight" is a claim
 * about a board, and with the board stored the question becomes whether the pattern
 * still works, which is the one thing you cannot answer from having memorised a diagram.
 * The **reason** is the other half of that question: the drill shows the change, asks
 * you for the why, and this is what it has to reveal.
 *
 * Both sit behind a press, because most points will never carry either and three inputs
 * on every row would make answering four questions look like filling in a form. The
 * panel opens by itself on a point that already has one, so nothing written is hidden.
 *
 * The reason comes first because it is the one every boundary can have: a change you can
 * explain in a sentence is worth writing down whether or not you ever set the board up.
 */
function PointRow({
  point,
  asks,
  onText,
  onWhy,
  onFen,
  onRemove,
}: {
  point: EssentialsPoint
  /** What a reason answers here, from the sections table. Absent where none is asked. */
  asks?: string
  onText: (text: string) => void
  onWhy: (why: string | null) => void
  onFen: (fen: string | null) => void
  onRemove: () => void
}) {
  const testable = asks !== undefined
  const [open, setOpen] = useState(() => Boolean(point.fen || point.why))
  const [why, setWhy] = useState(point.why ?? '')
  const [fen, setFen] = useState(point.fen ?? '')

  const valid = fen.trim().length === 0 || fenIsValid(fen)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start gap-1.5">
        <textarea
          value={point.text}
          onChange={event => onText(event.target.value)}
          rows={1}
          aria-label="Point"
          placeholder="One point"
          className={`${TEXTAREA} flex-1 min-w-0`}
        />
        {testable && (
          <Button kind="quiet" aria-expanded={open} onClick={() => setOpen(current => !current)}>
            {open ? 'Less' : 'Why, position'}
          </Button>
        )}
        <Button kind="quiet" icon="trash" onClick={onRemove} title="Remove this point" aria-label="Remove this point" />
      </div>

      {testable && open && (
        <div className="grid sm:grid-cols-2 gap-3 pb-2">
          <Field label={asks[0].toUpperCase() + asks.slice(1)}>
            <input
              value={why}
              onChange={event => {
                setWhy(event.target.value)
                const next = event.target.value.trim()
                onWhy(next.length > 0 ? next : null)
              }}
              className={INPUT}
            />
          </Field>
          <Field
            label="Position"
            hint="A FEN of the board with this change made. Internalise shows it."
            error={valid ? null : 'That FEN will not read, so it is not stored yet.'}
          >
            <input
              value={fen}
              onChange={event => {
                setFen(event.target.value)
                const next = event.target.value.trim()
                onFen(next.length > 0 && fenIsValid(next) ? next : null)
              }}
              className={INPUT}
            />
          </Field>
        </div>
      )}
    </div>
  )
}
