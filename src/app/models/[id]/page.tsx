'use client'

import { Suspense, useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import Button from '@/components/Button'
import ConfirmDelete from '@/components/ConfirmDelete'
import DraftBanner from '@/components/DraftBanner'
import { Field, Label } from '@/components/Label'
import MoveNotes from '@/components/MoveNotes'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import PlayerTags from '@/components/PlayerTags'
import Panel from '@/components/Section'
import { UnsavedDot } from '@/components/Unsaved'
import { INPUT, TEXTAREA } from '@/components/ui'
import { Stat } from '@/components/ui/Figures'
import PageHeader from '@/components/ui/PageHeader'
import Segmented from '@/components/ui/Segmented'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import { clearDraft, draftSuperseded, readDraft, writeDraft } from '@/lib/draft'
import { deleteModelGame, getModelGames, updateModelGame } from '@/lib/firestore'
import { modelDrill, recallOf, weakMoves } from '@/lib/model-drill'
import {
  PGN_RESULTS,
  RESULT_LABEL,
  lineFromPgn,
  modelGameBody,
  modelGameChanged,
  modelGameHeaders,
  modelGameLabel,
  modelGameMeta,
  plyLabel,
} from '@/lib/model-game'
import { START_FEN, commentAt as setComment, moveLabel, moveNumberAt, onMainLine } from '@/lib/movetree'
import { withFrom } from '@/lib/nav'
import { lineOrientation } from '@/lib/pattern'
import { useCrumb } from '@/lib/use-crumb'
import { useLineEditor } from '@/lib/use-line-editor'
import type { DrillStat, ModelGame, NewModelGame, PatternLine } from '@/types/chess'

/** A shape that is not a model game is not worth restoring, and must not throw later. */
function isModelGame(body: unknown): boolean {
  const game = body as NewModelGame
  return Boolean(game) && typeof game.white === 'string' && Array.isArray(game.line?.moves)
}

function GameBody({ userId, gameId, openPly }: { userId: string; gameId: string; openPly?: number }) {
  /** What is on screen, edited or not. */
  const [game, setGame] = useState<NewModelGame | null>(null)
  /** The game as Firestore last confirmed it, which is what "unsaved" is measured against. */
  const [stored, setStored] = useState<NewModelGame | null>(null)
  /**
   * Your record on guessing this game's moves, read but never written here.
   *
   * It is not part of `NewModelGame` and must not become part of the working copy: the
   * editor has no business holding it, and a save that round-tripped it would write back
   * whatever it had when the page loaded. The drill writes it a key at a time.
   */
  const [drills, setDrills] = useState<Record<string, DrillStat>>({})
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [restored, setRestored] = useState<number | null>(null)
  const [reload, setReload] = useState(0)
  const [editing, setEditing] = useState(false)
  const crumb = useCrumb({ href: '/models', label: 'Model games' })

  useEffect(() => {
    let live = true

    getModelGames(userId)
      .then(loaded => {
        if (!live) return

        const found = loaded.find(entry => entry.id === gameId) ?? null
        if (!found) {
          setMissing(true)
          return
        }

        const body = modelGameBody(found)

        /*
          A draft on this device usually outranks what Firestore has, because it exists
          only where edits were made and not saved. It is restored rather than offered,
          unless another device has saved since — in which case it is work already moved
          past, and putting it back would undo what that device did.
        */
        const draft = readDraft<NewModelGame>('model', userId, gameId, isModelGame)
        const superseded = draft !== null && draftSuperseded(draft.editedAt, found.updatedAt)

        if (draft && !superseded && modelGameChanged(draft.body, body)) {
          setGame(draft.body)
          setRestored(draft.editedAt)
        } else {
          if (draft) clearDraft('model', userId, gameId)
          setGame(body)
          setRestored(null)
        }

        setStored(body)
        setDrills(found.drills ?? {})
        setLoadError(null)
      })
      .catch(caught => {
        if (!live) return
        setLoadError(errorText(caught, 'Could not load that game.'))
      })

    return () => {
      live = false
    }
  }, [userId, gameId, reload])

  const unsaved = game !== null && stored !== null && modelGameChanged(game, stored)

  useEffect(() => {
    if (game && unsaved) writeDraft('model', userId, gameId, modelGameBody(game))
  }, [game, unsaved, userId, gameId])

  /** The browser's own warning, for the one exit the draft cannot cover. */
  useEffect(() => {
    if (!unsaved) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  if (loadError) return <LoadError message={loadError} onRetry={() => setReload(n => n + 1)} />
  if (missing) {
    return (
      <EmptyState title="This game is gone" action={<Button href="/models">Back to model games</Button>}>
        It was deleted, or the link is wrong.
      </EmptyState>
    )
  }
  if (!game) return <Skeleton rows={8} />

  async function commit() {
    if (!game) return
    setSaving(true)
    setError(null)
    try {
      await updateModelGame(userId, gameId, game)
      setStored(modelGameBody(game))
      clearDraft('model', userId, gameId)
      setRestored(null)
    } catch (caught) {
      setError(errorText(caught, 'Could not save. Your changes are still here.'))
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    setSaving(true)
    try {
      await deleteModelGame(userId, gameId)
      clearDraft('model', userId, gameId)
      window.location.href = '/models'
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that game.'))
      setSaving(false)
    }
  }

  /*
    The drill is built from the **stored** game rather than the working copy, since that
    is what has been drilled: re-pointing the board in an unsaved edit must not re-file
    what you already answered.
  */
  const recallGame: ModelGame = { ...(stored ?? game), id: gameId, drills }
  const drill = modelDrill(recallGame)
  const recall = drill ? recallOf(recallGame, drill) : null
  const weak = recall ? weakMoves(recall.moves) : []
  const here = `/models/${gameId}`

  return (
    <>
      <PageHeader
        title={modelGameLabel(game)}
        crumb={crumb}
        tags={
          <>
            {unsaved && <UnsavedDot title="This game has changes that are not saved" />}
            <PlayerTags userId={userId} model={recallGame} from={here} />
          </>
        }
        sub={modelGameMeta(game)}
        actions={
          <>
            <Button kind="default" icon="edit" aria-pressed={editing} onClick={() => setEditing(on => !on)}>
              {editing ? 'Done editing' : 'Edit'}
            </Button>
            {/* a link, because a drill with the moves beside it is not a drill */}
            {drill && (
              <Button kind={unsaved ? 'default' : 'primary'} icon="target" href={withFrom(`/models/${gameId}/drill`, here)}>
                Drill from move {moveNumberAt((game.line.startFen ?? '').trim() || START_FEN, drill.start)}
              </Button>
            )}
            {unsaved && (
              <Button onClick={commit} busy={saving}>
                Save changes
              </Button>
            )}
          </>
        }
      />

      {restored !== null && unsaved && <DraftBanner at={restored} what="game" />}
      {error && <Notice tone="bad">{error}</Notice>}

      <GameEditor game={game} onChange={setGame} openPly={openPly} editing={editing}>
        {recall && recall.runs > 0 && (
          <Panel title="How well you remember it">
            <div className="flex gap-8 flex-wrap">
              <Stat value={`${recall.lastFound} of ${recall.asked}`} label="moves right last time" />
              <Stat value={`${recall.share}%`} label={`over ${recall.runs} run${recall.runs === 1 ? '' : 's'}`} />
            </div>
            {weak.length === 0 ? (
              <p className="text-sm text-ink-3">You have found every move you were asked for.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                <h3 className="text-sm font-medium text-ink">Moves you miss</h3>
                {weak.map(move => (
                  <div key={move.ply} className="flex items-baseline gap-3 text-sm">
                    <span className="w-24 shrink-0 text-ink">{move.label}</span>
                    <span className="text-ink-3 tabular-nums">
                      found {move.stat?.correct} of {move.stat?.attempts}
                    </span>
                    {move.stat?.lastCorrect === false && <span className="text-loss">missed last time</span>}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        )}
        {editing && (
          <div>
            <ConfirmDelete
              onConfirm={remove}
              label="Delete game"
              ask={`Delete ${modelGameLabel(game)}?`}
              warning="Your comments and the drill record go with it."
            />
          </div>
        )}
      </GameEditor>
    </>
  )
}

/**
 * The game and everything written on it, in one row: the board on the left and what is
 * being said about it on the right.
 *
 * Its own component so the line editor's cursor is mounted with a line in hand — the
 * ply a study cites is read once, in a lazy initialiser, and a hook cannot be given one
 * before the document has arrived.
 */
function GameEditor({
  game,
  onChange,
  openPly,
  editing,
  children,
}: {
  game: NewModelGame
  onChange: (next: NewModelGame) => void
  openPly?: number
  /** Whether the game's own facts and its PGN are on screen to change. */
  editing: boolean
  /** What else belongs beside the board. */
  children?: React.ReactNode
}) {
  const [pgnError, setPgnError] = useState<string | null>(null)

  const setLine = (line: PatternLine) => onChange({ ...game, line })
  const editor = useLineEditor(game.line, setLine, openPly)
  const { tree, home, path, standing, stepTo, resetCursor } = editor

  function setTree(...args: Parameters<typeof editor.setTree>) {
    setPgnError(null)
    editor.setTree(...args)
  }

  /**
   * The game as text. Pasting a fresh PGN over it re-reads the headers as well, since a
   * new game in the box is a new game — but only into the fields nothing has been typed
   * into, because a correction you made by hand must not be undone by the paste it was
   * correcting.
   */
  function setPgn(pgn: string) {
    try {
      const line = lineFromPgn(game.line, pgn)
      const headers = modelGameHeaders(pgn)
      setPgnError(null)
      resetCursor()
      onChange({
        ...game,
        line,
        white: game.white.trim() || headers.white,
        black: game.black.trim() || headers.black,
        event: game.event.trim() || headers.event,
        year: game.year ?? headers.year,
        result: game.result === '*' ? headers.result : game.result,
      })
    } catch (caught) {
      // the text is kept whatever happens: a typo mid-line must not throw away the rest
      setPgnError(caught instanceof Error ? caught.message : 'Could not read those moves.')
      setLine({ ...game.line, pgn })
    }
  }

  const at = path.length

  return (
    <div className="grid nav:grid-cols-2 gap-6 items-start">
      <div className="min-w-0 flex flex-col gap-3">
        <MoveTreeBoard
          tree={tree}
          path={path}
          onPath={stepTo}
          onTree={setTree}
          orientation={lineOrientation(game.line)}
          onFlip={() =>
            setLine({
              ...game.line,
              orientation: lineOrientation(game.line) === 'white' ? 'black' : 'white',
            })
          }
          home={home}
        />
        {/* set from where you stand: the move you are looking at is the move you mean */}
        <div className="flex items-center gap-3 flex-wrap text-sm text-ink-3">
          Opens on {plyLabel(game, game.line.startPly)}
          {at !== game.line.startPly && onMainLine(tree, path) && (
            <Button kind="default" size="sm" onClick={() => setLine({ ...game.line, startPly: at })}>
              Open here
            </Button>
          )}
        </div>
      </div>

      <div className="min-w-0 flex flex-col gap-4">
        {editing ? (
          <Panel title="The game">
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="White">
                <input
                  value={game.white}
                  onChange={event => onChange({ ...game, white: event.target.value })}
                  className={INPUT}
                />
              </Field>
              <Field label="Black">
                <input
                  value={game.black}
                  onChange={event => onChange({ ...game, black: event.target.value })}
                  className={INPUT}
                />
              </Field>
              <Field label="Event">
                <input
                  value={game.event}
                  onChange={event => onChange({ ...game, event: event.target.value })}
                  className={INPUT}
                />
              </Field>
              <Field label="Year">
                <input
                  value={game.year ?? ''}
                  onChange={event => {
                    const year = Number(event.target.value)
                    const next = { ...game }
                    // set or left out: an undefined value rejects the whole document
                    if (Number.isFinite(year) && year > 1400) next.year = year
                    else delete next.year
                    onChange(next)
                  }}
                  inputMode="numeric"
                  className={INPUT}
                />
              </Field>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Result</Label>
              <Segmented
                label="Result"
                options={PGN_RESULTS.map(result => ({
                  value: result,
                  label: result === '*' ? 'Unfinished' : result,
                  title: RESULT_LABEL[result],
                }))}
                value={game.result}
                onChange={result => onChange({ ...game, result })}
              />
            </div>
            <Field label="What it was about">
              <textarea
                value={game.description}
                onChange={event => onChange({ ...game, description: event.target.value })}
                rows={3}
                className={TEXTAREA}
              />
            </Field>
            <Field label="PGN" error={pgnError}>
              <textarea
                value={game.line.pgn}
                onChange={event => setPgn(event.target.value)}
                rows={4}
                className={TEXTAREA}
              />
            </Field>
          </Panel>
        ) : (
          game.description.trim().length > 0 && (
            <p className="text-base text-ink-2 whitespace-pre-wrap">{game.description}</p>
          )
        )}

        <Panel
          title={
            standing
              ? `Comment on ${moveLabel(tree.startFen, path.length - 1, standing.san, true)}`
              : 'Comments'
          }
        >
          <textarea
            aria-label="Your comment on this move"
            value={standing?.comment ?? ''}
            onChange={event => setTree(setComment(tree, path, event.target.value), path)}
            disabled={!standing}
            rows={3}
            placeholder={standing ? 'What this move does' : 'Step to a move to write on it'}
            className={TEXTAREA}
          />
          <MoveNotes tree={tree} path={path} onPath={stepTo} />
        </Panel>

        {children}
      </div>
    </div>
  )
}

function GameRoute() {
  const params = useParams<{ id: string }>()
  const search = useSearchParams()

  const ply = Number(search.get('ply'))
  return (
    <PageShell title="Model game" tab="Model" header={false}>
      {signedIn => (
        <GameBody
          userId={signedIn.uid}
          gameId={params.id}
          openPly={Number.isFinite(ply) && ply > 0 ? ply : undefined}
        />
      )}
    </PageShell>
  )
}

export default function ModelGamePage() {
  return (
    <Suspense fallback={<Skeleton rows={8} />}>
      <GameRoute />
    </Suspense>
  )
}
