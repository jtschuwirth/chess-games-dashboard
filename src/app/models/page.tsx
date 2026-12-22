'use client'

import { useCallback, useEffect, useState } from 'react'
import Chip from '@/components/Chip'
import ColorDot from '@/components/ColorDot'
import FormDialog from '@/components/FormDialog'
import { Field } from '@/components/Label'
import PageShell, { errorText } from '@/components/PageShell'
import { getModelGames, saveModelGame } from '@/lib/firestore'
import { modelDrill, recallLine, recallOf } from '@/lib/model-drill'
import { lineOrientation } from '@/lib/pattern'
import {
  emptyModelGame,
  lineFromPgn,
  modelGameHeaders,
  modelGameLabel,
  modelGameMeta,
  sortModelGames,
} from '@/lib/model-game'
import { COLOR_LABEL, type Color, type ModelGame } from '@/types/chess'
import { TEXTAREA } from '@/components/ui'
import Library, { List, ListRow } from '@/components/ui/Library'
import Button from '@/components/Button'


function ModelsBody({ userId }: { userId: string }) {
  const [games, setGames] = useState<ModelGame[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [pgn, setPgn] = useState('')
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [side, setSide] = useState<Color | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    () =>
      getModelGames(userId)
        .then(loaded => {
          setGames(loaded)
          setLoadError(null)
        })
        .catch(caught => setLoadError(errorText(caught, 'Could not load your model games.'))),
    [userId],
  )

  useEffect(() => {
    load()
  }, [load])

  /**
   * A pasted game becomes a document, named by its own headers.
   *
   * The players, the event, the year and the result are read off the PGN rather than
   * typed in again — a game copied from a database carries all four, and asking for them
   * is asking for what the paste already said. Anything the headers did not carry is left
   * empty for the game's own page to fill in.
   */
  async function create() {
    if (pgn.trim().length === 0) return

    setBusy(true)
    setError(null)
    try {
      const blank = emptyModelGame(Date.now())
      const game = {
        ...blank,
        ...modelGameHeaders(pgn),
        // throws on a PGN that will not read, which is caught below with the text kept
        line: lineFromPgn(blank.line, pgn),
      }

      await saveModelGame(userId, game)
      setPgn('')
      setAdding(false)
      await load()
    } catch (caught) {
      setError(errorText(caught, 'Could not read that game.'))
    } finally {
      setBusy(false)
    }
  }

  const list = sortModelGames(games ?? [])
  const needle = text.trim().toLowerCase()
  const shown = list.filter(
    game =>
      (!side || lineOrientation(game.line) === side) &&
      [game.white, game.black, game.event, String(game.year ?? ''), game.description]
        .join(' ')
        .toLowerCase()
        .includes(needle),
  )

  return (
    <Library
      title="Model games"
      sub="Games by other players, kept to study. They never count in your results."
      actions={
        <Button icon="plus" onClick={() => setAdding(true)}>
          Add a game
        </Button>
      }
      search={{ value: text, onChange: setText, placeholder: 'Player, event or note' }}
      filters={(['white', 'black'] as Color[]).map(color => {
        const count = list.filter(game => lineOrientation(game.line) === color).length
        return (
          <Chip
            key={color}
            active={side === color}
            disabled={side !== color && count === 0}
            count={count}
            onClick={() => setSide(current => (current === color ? null : color))}
          >
            {COLOR_LABEL[color]}
          </Chip>
        )
      })}
      error={adding ? null : loadError}
      onRetry={load}
      loading={games === null}
      count={list.length}
      shown={shown.length}
      onClear={() => {
        setText('')
        setSide(null)
      }}
      empty={{ title: 'No model games yet', text: 'Paste in the game your book spends four pages on.' }}
      before={
        <FormDialog
          open={adding}
          onClose={() => setAdding(false)}
          title="Add a game"
          submit="Add game"
          busy={busy}
          disabled={pgn.trim().length === 0}
          error={error}
          onSubmit={create}
        >
          <Field label="PGN" hint="The players, event, year and result are read from it.">
            <textarea
              data-autofocus
              value={pgn}
              onChange={event => setPgn(event.target.value)}
              rows={8}
              placeholder={'[White "Karpov, Anatoly"]\n[Black "Spassky, Boris"]\n\n1. e4 c6 2. d4 d5'}
              className={TEXTAREA}
            />
          </Field>
        </FormDialog>
      }
    >
      <List>
        {shown.map(game => {
          const drill = modelDrill(game)
          const recall = drill ? recallLine(recallOf(game, drill)) : undefined
          return (
            <ListRow
              key={game.id}
              href={`/models/${game.id}`}
              lead={<ColorDot color={lineOrientation(game.line)} size="w-2.5 h-2.5" />}
              title={modelGameLabel(game)}
              sub={[modelGameMeta(game), game.description].filter(Boolean).join('. ')}
            >
              {/* absent until it has been drilled: 0 of 18 would read as a game you cannot remember */}
              {recall && <span className="max-nav:hidden text-sm text-ink-3 whitespace-nowrap">{recall}</span>}
              {drill && (
                <Button kind="default" size="sm" href={`/models/${game.id}/drill`} className="max-nav:hidden">
                  Drill from move {Math.floor(drill.start / 2) + 1}
                </Button>
              )}
            </ListRow>
          )
        })}
      </List>
    </Library>
  )
}

export default function ModelsPage() {
  return (
    <PageShell title="Model games" header={false}>
      {user => <ModelsBody userId={user.uid} />}
    </PageShell>
  )
}
