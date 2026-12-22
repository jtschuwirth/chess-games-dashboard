'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import ColorDot from '@/components/ColorDot'
import MethodCard from '@/components/MethodCard'
import MoveLogForm from '@/components/MoveLogForm'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import { Field, Label } from '@/components/Label'
import Modal from '@/components/Modal'
import { UnsavedDot } from '@/components/Unsaved'
import PageHeader from '@/components/ui/PageHeader'
import Segmented from '@/components/ui/Segmented'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import { useCrumb } from '@/lib/use-crumb'
import Panel from '@/components/Section'
import {
  dailyBody,
  dailyFromTree,
  dailyProgress,
  dailyTree,
  emptyLog,
  inBookAt,
  isYourMove,
  logHasContent,
  logProgress,
  uploadFrom,
  withBookEnd,
  yourPlies,
} from '@/lib/daily'
import DailyReviewPanel from '@/components/DailyReviewPanel'
import { clearDraft, readDraft, writeDraft } from '@/lib/draft'
import {
  deleteDailyGame,
  gameDocId,
  getDailyGames,
  getGames,
  getMoveSteps,
  saveGames,
  updateDailyGame,
} from '@/lib/firestore'
import { withFrom } from '@/lib/nav'
import {
  mainPath,
  moveLabel,
  moveNumberAt,
  pathOfLine,
  sansAlong,
  START_FEN,
} from '@/lib/movetree'
import type { DailyGame, GameRecord, GameResult, MoveLog, MoveStep } from '@/types/chess'
import { INPUT, LINK, TEXTAREA } from '@/components/ui'
import ConfirmDelete from '@/components/ConfirmDelete'
import DraftBanner from '@/components/DraftBanner'


function DailyGameBody({ userId, gameId }: { userId: string; gameId: string }) {
  const router = useRouter()
  const [game, setGame] = useState<DailyGame | null>(null)
  const [missing, setMissing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  /** The dialog holding the result, the opponent and the note on the whole game. */
  const [finishing, setFinishing] = useState(false)
  const crumb = useCrumb({ href: '/daily', label: 'Daily games' })
  const stepsHref = withFrom('/daily/steps', `/daily/${gameId}`)
  const [error, setError] = useState<string | null>(null)
  const [restored, setRestored] = useState<number | null>(null)
  /** The game as the server last had it, for what "unsaved" means. */
  const [savedGame, setSavedGame] = useState<DailyGame | null>(null)
  /** The stored games, for the one this became once it was brought in. */
  const [games, setGames] = useState<GameRecord[] | null>(null)
  /** The loop: the steps this move is asked, read at the point of display. */
  const [steps, setSteps] = useState<MoveStep[] | null>(null)
  const [bringing, setBringing] = useState(false)
  /**
   * Where the board is standing, held as the moves leading there rather than as node
   * ids: every edit writes the line back out as a PGN and `fromPgn` mints fresh ids on
   * the way back in, so a path of ids is stale the instant you play a move. Null means
   * the end of the game, which is where a daily game is nearly always being read from.
   */
  const [cursor, setCursor] = useState<string[] | null>(null)

  const load = useCallback(
    () =>
      Promise.all([getDailyGames(userId), getGames(userId), getMoveSteps(userId)])
        .then(([loaded, stored, loop]) => {
          setGames(stored)
          setSteps(loop)
          const found = loaded.find(entry => entry.id === gameId) ?? null
          setMissing(found === null)
          if (!found) return

          const draft = readDraft<DailyGame>(
            'daily',
            userId,
            gameId,
            body => Boolean(body) && typeof (body as DailyGame).pgn === 'string',
          )

          setSavedGame(found)

          if (draft && (!found.updatedAt || draft.editedAt >= found.updatedAt)) {
            setGame({ ...draft.body, id: gameId })
            setRestored(draft.editedAt)
          } else {
            if (draft) clearDraft('daily', userId, gameId)
            setGame(found)
            setRestored(null)
          }
          setLoadError(null)
        })
        .catch(caught => setLoadError(errorText(caught, 'Could not load that game.'))),
    [userId, gameId],
  )

  useEffect(() => {
    load()
  }, [load])

  /* Every edit is a function of the current value: several handlers in one React batch
     all read the same render, so anything else loses all but the last. */
  const edit = useCallback(
    (update: (current: DailyGame) => DailyGame) => {
      setGame(current => {
        if (!current) return current
        const next = update(current)
        writeDraft('daily', userId, gameId, next)
        return next
      })
    },
    [userId, gameId],
  )

  const tree = useMemo(() => (game ? dailyTree(game) : null), [game])

  const path = useMemo(() => {
    if (!tree || !game) return []
    if (cursor === null) return mainPath(tree, game.moves.length)
    if (cursor.length === 0) return []
    return pathOfLine(tree, cursor) ?? mainPath(tree, game.moves.length)
  }, [tree, game, cursor])

  const dirty = useMemo(
    () =>
      game !== null &&
      JSON.stringify(dailyBody(game)) !==
        JSON.stringify(savedGame ? dailyBody(savedGame) : null),
    [game, savedGame],
  )

  const progress = useMemo(() => (game ? dailyProgress(game) : null), [game])

  /*
   * The game document this became. Looked up by the id it would have been given as well
   * as by the link stored on the daily game, so a game brought in and then edited before
   * the link was written is still found rather than brought in twice.
   */
  const record = useMemo(() => {
    if (!game || !games) return null
    const id = game.gameId ?? gameDocId('upload', `daily${game.id}`)
    return games.find(entry => entry.id === id) ?? null
  }, [game, games])

  /**
   * Bring the finished game in as an ordinary game document.
   *
   * The link is written straight to the server around the baseline, the way a plan day
   * saves: this is one field, and it must not be the thing that commits whatever else
   * you had half-written on the page.
   */
  async function bringIn() {
    if (!game || !savedGame || bringing) return
    setBringing(true)
    setError(null)
    try {
      await saveGames(userId, [uploadFrom(game)])
      // the write went through this device's copy, so the copy already has it
      setGames(await getGames(userId))

      const id = gameDocId('upload', `daily${game.id}`)
      await updateDailyGame(userId, gameId, dailyBody({ ...savedGame, gameId: id }))
      setSavedGame(current => (current ? { ...current, gameId: id } : current))
      edit(current => ({ ...current, gameId: id }))
    } catch (caught) {
      setError(errorText(caught, 'Could not bring that game in.'))
    } finally {
      setBringing(false)
    }
  }

  async function save() {
    if (!game) return
    setSaving(true)
    setError(null)
    try {
      // logs opened and never written are dropped, the same as an empty exercise
      const logs = Object.fromEntries(
        Object.entries(game.logs).filter(([, log]) => logHasContent(log)),
      )
      const kept = { ...game, logs }
      await updateDailyGame(userId, gameId, dailyBody(kept))
      clearDraft('daily', userId, gameId)
      setGame(kept)
      setSavedGame(kept)
      setRestored(null)
    } catch (caught) {
      setError(errorText(caught, 'Could not save that game.'))
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    setSaving(true)
    try {
      await deleteDailyGame(userId, gameId)
      clearDraft('daily', userId, gameId)
      router.push('/daily')
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that game.'))
      setSaving(false)
    }
  }

  if (loadError) return <LoadError message={loadError} onRetry={load} />
  if (missing) {
    return (
      <EmptyState title="This game is gone" action={<Button href="/daily">Back to daily games</Button>}>
        It was deleted, or the link is wrong.
      </EmptyState>
    )
  }
  if (!game || !tree || !progress || !steps) return <Skeleton rows={8} />

  /** The move about to be played from where the board is standing. */
  const ply = path.length
  const yours = isYourMove(game.color, ply)
  const log: MoveLog = game.logs[String(ply)] ?? emptyLog(ply)
  const inBook = inBookAt(game, ply)
  const answered = logProgress(steps, log, inBook)

  /** One move's log, rewritten against whatever it currently holds. */
  function editLogAt(at: number, update: (current: MoveLog) => MoveLog) {
    edit(current => {
      const key = String(at)
      const existing = current.logs[key] ?? emptyLog(at)
      return { ...current, logs: { ...current.logs, [key]: update(existing) } }
    })
  }

  function editLog(update: (current: MoveLog) => MoveLog) {
    editLogAt(ply, update)
  }

  const written = yourPlies(game, game.moves.length - 1).filter(at =>
    logHasContent(game.logs[String(at)] ?? emptyLog(at)),
  )
  const turn = isYourMove(game.color, game.moves.length)
  const next = moveNumberAt(START_FEN, game.moves.length)

  return (
    <>
      <PageHeader
        title={`Against ${game.opponent.trim() || 'an unnamed opponent'}`}
        crumb={crumb}
        tags={dirty && <UnsavedDot title="This game has changes that are only on this device" />}
        sub={
          <span className="inline-flex items-center gap-2 flex-wrap">
            <ColorDot color={game.color} />
            {game.finished
              ? `Finished${game.result ? `, ${game.result === 'win' ? 'won' : game.result === 'loss' ? 'lost' : 'drawn'}` : ''}.`
              : `Move ${next}, ${turn ? 'your' : 'their'} turn.`}{' '}
            {progress.logged} of {progress.moves} moves written up.
          </span>
        }
        actions={
          <>
            {game.url && (
              <Button kind="quiet" icon="external" href={game.url} external>
                Open on the site
              </Button>
            )}
            <Button kind="default" icon="edit" onClick={() => setFinishing(true)}>
              {game.finished ? 'Edit game' : 'Finish the game'}
            </Button>
            <Button kind="default" onClick={save} disabled={!dirty} busy={saving}>
              Save
            </Button>
          </>
        }
      />

      {restored !== null && dirty && <DraftBanner at={restored} what="game" />}
      {error && <Notice tone="bad">{error}</Notice>}

      <Modal open={finishing} onClose={() => setFinishing(false)} title={game.finished ? 'Edit game' : 'Finish the game'}>
        <div className="p-5 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>How did it end?</Label>
            <Segmented
              label="How did it end?"
              options={[
                { value: null, label: 'Still playing' },
                { value: 'win' as GameResult, label: 'Won' },
                { value: 'draw' as GameResult, label: 'Drew' },
                { value: 'loss' as GameResult, label: 'Lost' },
              ]}
              value={game.finished ? (game.result ?? null) : null}
              onChange={result =>
                edit(current => {
                  const next = { ...current, finished: result !== null }
                  if (result === null) delete next.result
                  else next.result = result
                  return next
                })
              }
            />
          </div>
          <Field label="Opponent">
            <input
              value={game.opponent}
              onChange={event => edit(current => ({ ...current, opponent: event.target.value }))}
              className={INPUT}
            />
          </Field>
          <Field label="What the game taught you">
            <textarea
              value={game.note}
              onChange={event => edit(current => ({ ...current, note: event.target.value }))}
              rows={3}
              className={TEXTAREA}
            />
          </Field>
          <div className="flex items-center gap-2">
            <Button
              onClick={() => {
                setFinishing(false)
                save()
              }}
            >
              Save
            </Button>
            <ConfirmDelete
              onConfirm={remove}
              disabled={saving}
              label="Delete game"
              ask="Delete this game?"
              warning="Its moves and everything you wrote on them go with it."
              className="ml-auto"
            />
          </div>
        </div>
      </Modal>

      <div className="grid nav:grid-cols-2 gap-6 items-start">
        <div className="min-w-0 flex flex-col gap-4 nav:sticky nav:top-0">
          {/* no engine while the game is still being played: the move is yours to find */}
          <MoveTreeBoard
            tree={tree}
            path={path}
            engine={game.finished}
            orientation={game.color}
            onPath={at => setCursor(sansAlong(tree, at))}
            onTree={(next, at) => {
              edit(current => dailyFromTree(current, next))
              setCursor(sansAlong(next, at))
            }}
          />

          {written.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label>Moves you wrote up</Label>
              <div className="flex flex-wrap gap-1.5">
                {written.map(at => (
                  <Chip
                    key={at}
                    active={at === ply}
                    onClick={() => setCursor(sansAlong(tree, mainPath(tree, at)))}
                  >
                    {game.moves[at] ? moveLabel(START_FEN, at, game.moves[at], true) : `Move ${moveNumberAt(START_FEN, at)}`}
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="min-w-0 flex flex-col gap-4">
          {!yours ? (
            <Notice tone="info">Their move. Play it on the board, then the steps are about your reply.</Notice>
          ) : steps.length === 0 ? (
            <Panel title="Your steps">
              <MethodCard steps={steps} editHref={stepsHref} />
            </Panel>
          ) : (
            <Panel
              title={
                game.moves[ply] ? moveLabel(START_FEN, ply, game.moves[ply], true) : `Move ${moveNumberAt(START_FEN, ply)}`
              }
              meta={`${answered.answered} of ${answered.asked} steps answered`}
            >
              <MoveLogForm
                key={`${ply}:${inBook}`}
                steps={steps}
                log={log}
                color={game.color}
                inBook={inBook}
                onBook={out => edit(current => withBookEnd(current, ply, out))}
                onChange={editLog}
              />
            </Panel>
          )}

          {game.finished && (
            <Panel title="What the engine says">
              <DailyReviewPanel
                steps={steps}
                game={game}
                record={record}
                onFile={editLogAt}
                onBringIn={bringIn}
                bringing={bringing}
                error={null}
              />
            </Panel>
          )}

          {game.note.trim().length > 0 && (
            <Panel title="What the game taught you">
              <p className="text-base text-ink-2 whitespace-pre-wrap">{game.note}</p>
            </Panel>
          )}

          {steps.length > 0 && (
            <Link href={stepsHref} className={`${LINK} self-start`}>
              Edit the steps
            </Link>
          )}
        </div>
      </div>
    </>
  )
}

export default function DailyGamePage() {
  const params = useParams<{ id: string }>()

  return (
    <PageShell title="Daily game" tab="Daily" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <DailyGameBody key={params.id} userId={user.uid} gameId={params.id} />
        </Suspense>
      )}
    </PageShell>
  )
}
