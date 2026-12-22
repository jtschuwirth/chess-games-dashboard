'use client'

import { useCallback, useEffect, useState } from 'react'
import Chip from '@/components/Chip'
import ColorDot from '@/components/ColorDot'
import MethodCard from '@/components/MethodCard'
import FormDialog from '@/components/FormDialog'
import { Field, Label } from '@/components/Label'
import PageShell, { errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import { dailyProgress, isYourMove } from '@/lib/daily'
import { allLogs, failureTally } from '@/lib/daily-review'
import { getDailyGames, getMoveSteps, saveDailyGame } from '@/lib/firestore'
import { withFrom } from '@/lib/nav'
import type { Color, DailyGame, MoveStep } from '@/types/chess'
import { INPUT } from '@/components/ui'
import Button from '@/components/Button'
import { Meter } from '@/components/ui/Figures'
import Library, { List, ListRow } from '@/components/ui/Library'
import Segmented from '@/components/ui/Segmented'
import Tag from '@/components/ui/Tag'

type State = 'yours' | 'theirs' | 'finished'
const STATE_LABEL: Record<State, string> = { yours: 'Your move', theirs: 'Their move', finished: 'Finished' }


function DailyBody({ userId }: { userId: string }) {
  const [games, setGames] = useState<DailyGame[] | null>(null)
  /** The loop as it stands — the steps every game on this page is played through. */
  const [steps, setSteps] = useState<MoveStep[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [opponent, setOpponent] = useState('')
  const [color, setColor] = useState<Color>('white')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<State | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    () =>
      Promise.all([getDailyGames(userId), getMoveSteps(userId)])
        .then(([loaded, loop]) => {
          setGames(loaded)
          setSteps(loop)
          setLoadError(null)
        })
        .catch(caught => setLoadError(errorText(caught, 'Could not load your daily games.'))),
    [userId],
  )

  useEffect(() => {
    load()
  }, [load])

  async function create() {
    if (opponent.trim().length === 0) return
    setBusy(true)
    setError(null)
    try {
      await saveDailyGame(userId, {
        opponent: opponent.trim(),
        color,
        ...(url.trim().length > 0 ? { url: url.trim() } : {}),
        pgn: '',
        moves: [],
        logs: {},
        finished: false,
        note: '',
        // stamped on the press rather than in a render, which the purity rule forbids
        createdAt: Date.now(),
      })
      setOpponent('')
      setUrl('')
      setAdding(false)
      await load()
    } catch (caught) {
      setError(errorText(caught, 'Could not start that game.'))
    } finally {
      setBusy(false)
    }
  }

  const list = games ?? []
  const states = new Map(
    list.map(game => [
      game.id,
      (game.finished ? 'finished' : isYourMove(game.color, game.moves.length) ? 'yours' : 'theirs') as State,
    ]),
  )
  const needle = text.trim().toLowerCase()
  const shown = list.filter(
    game => (!picked || states.get(game.id) === picked) && game.opponent.toLowerCase().includes(needle),
  )
  const tally = failureTally(steps ?? [], allLogs(list))

  return (
    <>
      <Library
        title="Daily games"
        sub="Slow games, with your thinking written down at every move."
        actions={
          <>
            <Button kind="default" href={withFrom('/daily/steps', '/daily')}>
              Edit move steps
            </Button>
            <Button icon="plus" onClick={() => setAdding(true)}>
              New game
            </Button>
          </>
        }
        search={{ value: text, onChange: setText, placeholder: 'Opponent' }}
        filters={(Object.keys(STATE_LABEL) as State[]).map(state => {
          const count = list.filter(game => states.get(game.id) === state).length
          return (
            <Chip
              key={state}
              active={picked === state}
              disabled={picked !== state && count === 0}
              count={count}
              onClick={() => setPicked(current => (current === state ? null : state))}
            >
              {STATE_LABEL[state]}
            </Chip>
          )
        })}
        error={adding ? null : loadError}
        onRetry={load}
        loading={games === null || steps === null}
        count={list.length}
        shown={shown.length}
        onClear={() => {
          setText('')
          setPicked(null)
        }}
        empty={{ title: 'No daily games yet', text: 'Start one when you have a game to play at a few days a move.' }}
        before={
          <FormDialog
            open={adding}
            onClose={() => setAdding(false)}
            title="New game"
            submit="Start game"
            busy={busy}
            disabled={opponent.trim().length === 0}
            error={error}
            onSubmit={create}
          >
            <Field label="Opponent">
              <input
                data-autofocus
                value={opponent}
                onChange={event => setOpponent(event.target.value)}
                placeholder="Their username"
                className={INPUT}
              />
            </Field>
            <div className="flex flex-col gap-1.5">
              <Label>You play</Label>
              <Segmented
                label="You play"
                value={color}
                onChange={setColor}
                options={[
                  { value: 'white' as Color, label: 'White' },
                  { value: 'black' as Color, label: 'Black' },
                ]}
              />
            </div>
            <Field label="Link to the game" hint="Optional.">
              <input
                value={url}
                onChange={event => setUrl(event.target.value)}
                placeholder="https://"
                className={INPUT}
              />
            </Field>
          </FormDialog>
        }
      >
        <List>
          {shown.map(game => {
            const progress = dailyProgress(game)
            const state = states.get(game.id)
            const move = Math.floor(Math.max(0, game.moves.length - (game.finished ? 1 : 0)) / 2) + 1
            return (
              <ListRow
                key={game.id}
                href={`/daily/${game.id}`}
                lead={<ColorDot color={game.color} size="w-2.5 h-2.5" />}
                title={`Against ${game.opponent || 'an unnamed player'}`}
                sub={[
                  game.finished ? `Finished at move ${move}` : `Move ${move}`,
                  progress.moves > 0 ? `${progress.logged} of ${progress.moves} of your moves written up` : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
              >
                {state === 'yours' && <Tag tone="warn">Your move</Tag>}
                {state === 'finished' && <Tag>Finished</Tag>}
              </ListRow>
            )
          })}
        </List>
      </Library>

      {/* one game says you missed their bishop once; six say which step you do not run */}
      {tally.rows.length > 0 && (
        <Panel
          title="Steps that failed"
          meta={`${tally.filed} move${tally.filed === 1 ? '' : 's'} filed`}
        >
          <div className="flex flex-col gap-2.5">
            {tally.rows.map(row => (
              <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_minmax(60px,180px)_2rem] items-center gap-3 text-sm">
                <span className="text-ink">{row.label}</span>
                <Meter share={row.count / Math.max(...tally.rows.map(entry => entry.count))} tone="mistake" />
                <span className="text-right font-semibold text-ink">{row.count}</span>
              </div>
            ))}
          </div>
          {tally.unavoidable > 0 && (
            <p className="text-sm text-ink-3">
              {tally.unavoidable} more filed as nothing the steps would have caught.
            </p>
          )}
        </Panel>
      )}

      {steps && (
        <Panel title="Move steps" meta={`${steps.length} step${steps.length === 1 ? '' : 's'}`}>
          <MethodCard steps={steps} editHref={withFrom('/daily/steps', '/daily')} />
        </Panel>
      )}
    </>
  )
}

export default function DailyPage() {
  return (
    <PageShell title="Daily games" header={false}>
      {user => <DailyBody userId={user.uid} />}
    </PageShell>
  )
}
