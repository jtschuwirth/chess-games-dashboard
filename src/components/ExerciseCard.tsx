'use client'

import { useMemo, useState } from 'react'
import AddToDrills from '@/components/AddToDrills'
import Button from '@/components/Button'
import { Field, Label } from '@/components/Label'
import MoveNotes from '@/components/MoveNotes'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import PlayFromHere from '@/components/PlayFromHere'
import Panel from '@/components/Section'
import TagPicker from '@/components/TagPicker'
import { UnsavedDot } from '@/components/Unsaved'
import { INPUT, TEXTAREA } from '@/components/ui'
import { exerciseTitle, hasSolution, toPlay, withExerciseTags } from '@/lib/exercise'
import { playLabel } from '@/lib/board'
import { fenIsValid, lineOrientation, parsePatternPgn } from '@/lib/pattern'
import {
  commentAt as setComment,
  moveLabel,
  sansAlong,
  treeFromMoves,
  type MoveTree,
  type Path,
} from '@/lib/movetree'
import { useLineEditor } from '@/lib/use-line-editor'
import { tagName, type TagGroup } from '@/lib/tags'
import type { Exercise, PatternLine, PracticeGame } from '@/types/chess'

/** No moves in: one array, so that the position is not worked out on every render. */
const START: string[] = []

/**
 * One position to solve: the board you solve it on, and what you wrote about it once you
 * ask.
 *
 * An exercise with something written opens on the bare position, since the answer on
 * screen is an answer spoiled. Key it by the exercise, so going to another hides it again.
 */
export default function ExerciseCard({
  userId,
  guide,
  exercise,
  index,
  onChange,
  onSave,
  saving,
  unsaved,
  justSaved,
  tagGroups,
  practice,
  onPlayed,
}: {
  userId: string
  guide: { id: string; name: string }
  exercise: Exercise
  index: number
  onChange: (next: Exercise) => void
  /** Writes this one exercise and leaves the rest of the sheet unsaved. */
  onSave: () => void
  saving: boolean
  /** Whether this exercise differs from the copy the server holds. */
  unsaved: boolean
  justSaved: boolean
  /** Your tag vocabulary, the one your mistakes are tagged with. */
  tagGroups: TagGroup[]
  /** The sheet's games against Maia, and where a new one is kept. */
  practice: Record<string, PracticeGame> | undefined
  onPlayed: (played: PracticeGame) => Promise<void>
}) {
  // decided once: derived, the form would vanish under the first word written in it
  const [shown, setShown] = useState(() => !hasSolution(exercise))
  const [picking, setPicking] = useState(false)
  /** What you try before looking. Never written anywhere, so it cannot touch the answer. */
  const [scratch, setScratch] = useState<{ tree: MoveTree; path: Path } | null>(null)

  /*
   * Two complaints, not one. A bad FEN and a bad line are different mistakes about
   * different boxes, and a single slot put "check the move notation" under the position
   * field — sending you to the box you did not touch.
   */
  const [fenError, setFenError] = useState<string | null>(null)
  const [pgnError, setPgnError] = useState<string | null>(null)

  const { line } = exercise
  const setLine = (next: PatternLine) => onChange({ ...exercise, line: next })
  const editor = useLineEditor(line, setLine)
  const { tree, home, path, standing, stepTo, resetCursor } = editor

  /** A move played on the board replaces the line, so an old complaint about it goes. */
  function setTree(...args: Parameters<typeof editor.setTree>) {
    setPgnError(null)
    editor.setTree(...args)
  }

  /** The position. Kept whatever happens: half a pasted FEN is not a reason to lose it. */
  function setFen(startFen: string) {
    try {
      const moves = parsePatternPgn(line.pgn, startFen)
      setFenError(null)
      setPgnError(null)
      resetCursor()
      setLine({ ...line, startFen, moves })
    } catch {
      setFenError(
        !fenIsValid(startFen)
          ? 'That FEN will not read. Check the position.'
          : 'Your moves do not play from this position.',
      )
      setLine({ ...line, startFen })
    }
  }

  /** The solution as text, so a line can be pasted rather than dragged move by move. */
  function setPgn(pgn: string) {
    try {
      const moves = parsePatternPgn(pgn, line.startFen)
      setPgnError(null)
      resetCursor()
      setLine({ ...line, pgn, moves })
    } catch (caught) {
      // the text is kept whatever happens: a typo mid-line must not throw away the rest
      setPgnError(caught instanceof Error ? caught.message : 'Could not read those moves.')
      setLine({ ...line, pgn })
    }
  }

  const bare = useMemo(() => ({ tree: treeFromMoves([], tree.startFen), path: [] as Path }), [tree.startFen])
  const trying = scratch ?? bare
  const boardLine = useMemo(
    () => (shown ? sansAlong(tree, path) : sansAlong(trying.tree, trying.path)),
    [shown, tree, path, trying],
  )
  // decided once, like `shown`: a position being pasted in must not fold its own box away
  const [settingUp] = useState(() => !hasSolution(exercise))

  const footer = (
    <div className="flex items-center gap-2 flex-wrap border-t border-line pt-4">
      {shown ? (
        <Button
          kind={exercise.solved ? 'default' : 'primary'}
          icon={exercise.solved ? undefined : 'check'}
          onClick={() => onChange({ ...exercise, solved: !exercise.solved })}
        >
          {exercise.solved ? 'Mark as not solved' : 'Mark as solved'}
        </Button>
      ) : (
        <Button onClick={() => setShown(true)}>Show solution</Button>
      )}
      <Button kind="default" onClick={onSave} disabled={!unsaved} busy={saving}>
        Save
      </Button>
      {justSaved && !unsaved && <span className="text-sm text-win">Saved</span>}
      <div className="ml-auto flex gap-2 flex-wrap">
        {/* from the tree and not the position box, which may hold half a FEN */}
        <PlayFromHere
          practice={practice}
          color={toPlay(exercise)}
          startFen={tree.startFen}
          line={boardLine}
          cp={null}
          onPlayed={onPlayed}
        />
        {/* the exercise's own position, whatever is being tried on the board */}
        <AddToDrills
          userId={userId}
          startFen={tree.startFen}
          line={START}
          color={toPlay(exercise)}
          name={`${guide.name}: ${exerciseTitle(exercise, index)}`}
          origin={{ kind: 'exercise', id: guide.id, at: exercise.id }}
          tagNames={(exercise.tags ?? []).map(id => tagName(id, tagGroups))}
        />
      </div>
    </div>
  )

  return (
    <div className="grid nav:grid-cols-2 gap-6 items-start">
      <div className="min-w-0">
        {shown ? (
          <MoveTreeBoard
            tree={tree}
            path={path}
            onPath={stepTo}
            onTree={setTree}
            orientation={lineOrientation(line)}
            home={home}
          />
        ) : (
          /* no engine here: its lines over the board are the answer too */
          <MoveTreeBoard
            tree={trying.tree}
            path={trying.path}
            onPath={at => setScratch({ tree: trying.tree, path: at })}
            onTree={(next, at) => setScratch({ tree: next, path: at })}
            orientation={lineOrientation(line)}
            engine={false}
          />
        )}
      </div>

      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            {exerciseTitle(exercise, index)}
            {unsaved && <UnsavedDot title="This exercise has changes that are not saved" />}
          </span>
        }
        meta={playLabel(toPlay(exercise))}
        actions={
          shown &&
          hasSolution(exercise) && (
            <Button
              kind="quiet"
              size="sm"
              onClick={() => {
                setScratch(null)
                setShown(false)
              }}
            >
              Hide solution
            </Button>
          )
        }
      >
        {!shown ? (
          <p className="text-base text-ink-2">Try it on the board first. Nothing you play here is saved.</p>
        ) : (
          <>
            <p className="text-base text-ink-2">Play your solution on the board. Branches and comments stay with it.</p>

            <Field
              label={
                standing
                  ? `Comment on ${moveLabel(tree.startFen, path.length - 1, standing.san, true)}`
                  : 'Comment on a move'
              }
            >
              <textarea
                value={standing?.comment ?? ''}
                onChange={event => setTree(setComment(tree, path, event.target.value), path)}
                disabled={!standing}
                rows={2}
                placeholder={standing ? 'What this move does' : 'Play a move to write on it'}
                className={TEXTAREA}
              />
            </Field>
            <MoveNotes tree={tree} path={path} onPath={stepTo} />

            <Field label="Notes">
              <textarea
                value={line.note}
                onChange={event => setLine({ ...line, note: event.target.value })}
                rows={3}
                placeholder="The point of the exercise, what you missed, what to remember"
                className={TEXTAREA}
              />
            </Field>

            <div className="flex flex-col gap-1.5">
              <Label>Tags</Label>
              <TagPicker
                tags={exercise.tags ?? []}
                open={picking}
                onToggleOpen={() => setPicking(current => !current)}
                onChange={tags => onChange(withExerciseTags(exercise, tags))}
                patternTags={[]}
                groups={tagGroups}
              />
            </div>

            <details open={settingUp}>
              <summary className="text-sm font-medium text-ink-2 hover:text-ink">Name, position and moves</summary>
              <div className="flex flex-col gap-4 pt-3">
                <Field label="Name">
                  <input
                    value={line.title}
                    onChange={event => setLine({ ...line, title: event.target.value })}
                    placeholder={`Exercise ${index + 1}`}
                    className={INPUT}
                  />
                </Field>
                <Field label="Position" hint="Paste a FEN." error={fenError}>
                  <textarea
                    value={line.startFen ?? ''}
                    onChange={event => setFen(event.target.value)}
                    rows={2}
                    className={TEXTAREA}
                  />
                </Field>
                <Field label="Moves" hint="Paste the solution here if you have it as text." error={pgnError}>
                  <textarea
                    value={line.pgn}
                    onChange={event => setPgn(event.target.value)}
                    rows={2}
                    placeholder="1... Nxd4 2. cxd4 (2. exd4) 2... Qxd4"
                    className={TEXTAREA}
                  />
                </Field>
              </div>
            </details>
          </>
        )}
        {footer}
      </Panel>
    </div>
  )
}
