'use client'

import { useState } from 'react'
import Link from 'next/link'
import Panel from '@/components/Section'
import { INPUT, LINK, TEXTAREA } from '@/components/ui'
import { Result } from '@/components/ui/Figures'
import Segmented from '@/components/ui/Segmented'
import { Notice } from '@/components/ui/States'
import { Spinner } from '@/components/PageShell'
import { formatTimeControl, parseControlInput } from '@/lib/clocks'
import { saveGames } from '@/lib/firestore'
import { withFrom } from '@/lib/nav'
import { ratingListOf } from '@/lib/ratings'
import { MAX_GAMES } from '@/lib/sync'
import {
  hasPgnDate,
  isUnnamed,
  roundOf,
  roundTime,
  parseUpload,
  regularPlayer,
  splitPgnGames,
  timeClassOf,
  type UploadSide,
} from '@/lib/upload'
import type { Color, GameRecord, SyncedGame, UserProfile } from '@/types/chess'
import Button from '@/components/Button'

const SIDES: { value: UploadSide; label: string; title?: string }[] = [
  {
    value: 'detect',
    label: 'Work it out',
    title: 'Your linked usernames, then the name in most of the games, then the way a study was turned',
  },
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
]

/** One game read out of the paste, as the table holds it until Import. */
interface Row {
  pgn: string
  game: SyncedGame
  keep: boolean
  /** As typed — `90+30` — and checked by `parseControlInput` on import. */
  clock: string
  /** `yyyy-mm-dd`, or empty when the PGN carried no date and nothing has been typed. */
  date: string
  /** Who it was against, as typed — empty when the PGN said `?`. */
  opponent: string
  /** The tournament round as typed, empty for none. */
  round: string
  /** The rating list as typed, empty for none. */
  list: string
}

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** Noon UTC on the day typed, which every time zone files under the same day. */
const noonOf = (day: string) => Date.parse(`${day}T12:00:00Z`)

/**
 * Bringing in games no sync will ever find: over the board, a friend's, one from a book,
 * or a whole lichess study of them. Reading the paste is not importing it — the games
 * come back as a table first, where one can be dropped, turned to the other side, and
 * given the clock and the day a PGN of an over-the-board game almost never says. Only
 * Import writes, which is what lets a study of sixty chapters be migrated in one go
 * without its tournament-header chapters and its games of somebody else coming with it.
 */
export default function UploadPanel({
  userId,
  profile,
  lists,
  onUploaded,
}: {
  userId: string
  profile: UserProfile
  /** The rating lists there are to pick, FIDE's first. */
  lists: string[]
  onUploaded: (added: GameRecord[]) => void
}) {
  const [pgn, setPgn] = useState('')
  /** What was pasted past the cap, put back in the box once these are in. */
  const [leftOver, setLeftOver] = useState('')
  const [side, setSide] = useState<UploadSide>('detect')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [allClock, setAllClock] = useState('')
  const [allList, setAllList] = useState('')
  const [running, setRunning] = useState(false)
  const [notes, setNotes] = useState<string[]>([])
  const [added, setAdded] = useState<GameRecord[]>([])
  const [error, setError] = useState<string | null>(null)

  const usernames = [profile.chesscomUsername ?? '', profile.lichessUsername ?? '']

  function read() {
    setError(null)
    setAdded([])
    const pasted = splitPgnGames(pgn)
    const pgns = pasted.slice(0, MAX_GAMES)
    setLeftOver(pasted.slice(MAX_GAMES).join('\n\n'))
    const regular = side === 'detect' ? regularPlayer(pgns) : null
    const options = { side, usernames: regular ? [...usernames, regular] : usernames }
    const read: Row[] = []
    const warnings: string[] = []

    pgns.forEach((one, index) => {
      const { game, warning } = parseUpload(one, options, index)
      if (warning) warnings.push(warning)
      if (!game) return
      read.push({
        pgn: one,
        game,
        keep: true,
        clock: game.timeControl ? formatTimeControl(game.timeControl) : '',
        date: hasPgnDate(one) ? dayOf(game.playedAt) : '',
        opponent: isUnnamed(game.opponent) ? '' : game.opponent,
        round: game.round === undefined ? '' : String(game.round),
        list: '',
      })
    })

    // in the order they were played: by day, then by round
    setRows(read.sort((a, b) => a.game.playedAt - b.game.playedAt))
    if (pasted.length > MAX_GAMES) {
      warnings.unshift(
        `Only the first ${MAX_GAMES} of ${pasted.length} games. The rest will be in the box after you import these.`,
      )
    }
    setNotes(read.length === 0 && warnings.length === 0 ? ['Nothing to read. Paste a PGN first.'] : warnings)
  }

  function patchRow(index: number, patch: Partial<Row>) {
    setRows(current => current && current.map((row, at) => (at === index ? { ...row, ...patch } : row)))
  }

  function turn(index: number, color: Color) {
    setRows(
      current =>
        current &&
        current.map((row, at) => {
          if (at !== index) return row
          const { game } = parseUpload(row.pgn, { side: color, usernames: [] }, at)
          // the name that was there is you now: the box takes the other player's
          return game ? { ...row, game, opponent: isUnnamed(game.opponent) ? '' : game.opponent } : row
        }),
    )
  }

  const kept = (rows ?? []).filter(row => row.keep)
  const badClock = kept.filter(row => row.clock.trim() !== '' && parseControlInput(row.clock) === null)
  const badRound = kept.filter(row => row.round.trim() !== '' && roundOf(row.round) === undefined)

  async function importKept() {
    setRunning(true)
    setError(null)

    try {
      const games = kept.map(row => {
        const control = row.clock.trim() === '' ? '' : (parseControlInput(row.clock) ?? '')
        const round = roundOf(row.round)
        const ratingList = ratingListOf(row.list, lists)
        const day = row.date ? noonOf(row.date) : row.game.playedAt
        const rest = { ...row.game }
        delete rest.round
        return {
          ...rest,
          ...(round === undefined ? {} : { round }),
          ...(ratingList === undefined ? {} : { ratingList }),
          timeControl: control,
          timeClass: timeClassOf(control),
          playedAt: round === undefined && !row.date ? row.game.playedAt : roundTime(day, round),
          opponent: row.opponent.trim() || row.game.opponent,
        }
      })
      const result = await saveGames(userId, games)
      setAdded(result.added)
      setNotes([
        `${result.added.length} added${
          result.updated + result.unchanged > 0 ? `, ${result.updated + result.unchanged} already stored` : ''
        }.`,
      ])
      onUploaded(result.added)
      setRows(null)
      setPgn(leftOver)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not import those games.')
    } finally {
      setRunning(false)
    }
  }

  return (
    <Panel title={rows === null ? 'Paste a game' : 'Check what was read'}>
      {rows === null ? (
        <>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="pgn" className="text-sm font-medium text-ink">
                PGN
              </label>
              <label className={`${LINK} cursor-pointer has-focus-visible:outline-2`}>
                Choose a file
                <input
                  type="file"
                  accept=".pgn,text/plain"
                  className="sr-only"
                  onChange={async event => {
                    const file = event.target.files?.[0]
                    if (file) setPgn(await file.text())
                    event.target.value = ''
                  }}
                />
              </label>
            </div>
            <textarea
              id="pgn"
              value={pgn}
              onChange={event => setPgn(event.target.value)}
              rows={7}
              placeholder="Paste one game or a whole file, a Lichess study export included"
              className={TEXTAREA}
            />
            <span className="text-sm text-ink-3">
              Games you import count in every view, like synced ones. Nothing is stored until you have
              checked them.
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">I played</span>
            <Segmented label="I played" options={SIDES} value={side} onChange={setSide} />
          </div>

          <div>
            <Button
              onClick={read}
              disabled={pgn.trim().length === 0}
              size="md"
            >
              Read games
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3 flex-wrap">
            <label htmlFor="all-clock" className="text-sm font-medium text-ink">Time control for all</label>
            <input
              id="all-clock"
              value={allClock}
              onChange={event => setAllClock(event.target.value)}
              placeholder="90+30"
              className={`${INPUT} w-24`}
            />
            <Button
              kind="default"
              onClick={() => setRows(current => current && current.map(row => ({ ...row, clock: allClock })))}
              disabled={allClock.trim() !== '' && parseControlInput(allClock) === null}
            >
              Apply
            </Button>
            <span className="text-sm text-ink-3">minutes + seconds a move</span>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <label htmlFor="all-list" className="text-sm font-medium text-ink">Rated on, for all</label>
            <input
              id="all-list"
              list="rating-lists"
              maxLength={40}
              value={allList}
              onChange={event => setAllList(event.target.value)}
              placeholder="FIDE standard"
              className={`${INPUT} w-44`}
            />
            <datalist id="rating-lists">
              {lists.map(list => (
                <option key={list} value={list} />
              ))}
            </datalist>
            <Button
              kind="default"
              onClick={() => setRows(current => current && current.map(row => ({ ...row, list: allList })))}
            >
              Apply
            </Button>
            <span className="text-sm text-ink-3">FIDE, or your federation: Chile, USCF rapid</span>
          </div>

          <div className="-mx-4 nav:-mx-5 overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Round</th>
                  <th>Opponent</th>
                  <th>You</th>
                  <th>Result</th>
                  <th className="r">Moves</th>
                  <th>Time control</th>
                  <th>Rated on</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const { game } = row
                  const clockBad = row.clock.trim() !== '' && parseControlInput(row.clock) === null
                  return (
                    <tr
                      key={index}
                      className={row.keep ? '' : 'opacity-45'}
                    >
                      <td>
                        <input
                          type="date"
                          value={row.date}
                          onChange={event => patchRow(index, { date: event.target.value })}
                          title={row.date ? undefined : 'The PGN says no date, so it would be filed under today'}
                          className={`bg-inset border rounded-control px-1.5 py-1 text-sm text-ink ${
                            row.date ? 'border-line-strong' : 'border-mistake/40'
                          }`}
                        />
                      </td>
                      <td>
                        <input
                          value={row.round}
                          onChange={event => patchRow(index, { round: event.target.value })}
                          inputMode="numeric"
                          placeholder="—"
                          aria-label="Round"
                          className={`w-12 bg-inset border rounded-control px-1.5 py-1 text-sm text-ink placeholder:text-ink-3 ${
                            row.round.trim() === '' || roundOf(row.round) !== undefined
                              ? 'border-line-strong'
                              : 'border-loss/40'
                          }`}
                        />
                      </td>
                      <td>
                        <input
                          value={row.opponent}
                          onChange={event => patchRow(index, { opponent: event.target.value })}
                          placeholder="opponent?"
                          aria-label="Opponent"
                          className={`w-44 bg-inset border rounded-control px-1.5 py-1 text-sm text-ink placeholder:text-ink-3 ${
                            row.opponent.trim() ? 'border-line-strong' : 'border-mistake/40'
                          }`}
                        />
                        <span className="block text-xs text-ink-3 truncate max-w-xs">
                          {game.opponentRating !== null ? `${game.opponentRating}, ` : ''}
                          {game.openingName && game.openingName !== '?' ? game.openingName : ''}
                        </span>
                      </td>
                      <td>
                        <Segmented<Color>
                          label="Your side"
                          options={[
                            { value: 'white', label: 'White' },
                            { value: 'black', label: 'Black' },
                          ]}
                          value={game.color}
                          onChange={color => turn(index, color)}
                        />
                      </td>
                      <td>
                        <Result result={game.result} />
                      </td>
                      <td className="r">
                        {Math.ceil(game.moves.length / 2)}
                      </td>
                      <td>
                        <input
                          value={row.clock}
                          onChange={event => patchRow(index, { clock: event.target.value })}
                          placeholder="none"
                          className={`w-20 bg-inset border rounded-control px-1.5 py-1 text-sm text-ink placeholder:text-ink-3 ${
                            clockBad ? 'border-loss/40' : 'border-line-strong'
                          }`}
                        />
                      </td>
                      <td>
                        <input
                          list="rating-lists"
                          maxLength={40}
                          value={row.list}
                          onChange={event => patchRow(index, { list: event.target.value })}
                          placeholder="none"
                          aria-label="Rated on"
                          className="w-32 bg-inset border border-line-strong rounded-control px-1.5 py-1 text-sm text-ink placeholder:text-ink-3"
                        />
                      </td>
                      <td className="r">
                        <Button kind="quiet" size="sm" onClick={() => patchRow(index, { keep: !row.keep })}>
                          {row.keep ? 'Leave out' : 'Bring back'}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <Button
              onClick={importKept}
              disabled={running || kept.length === 0 || badClock.length > 0 || badRound.length > 0}
              size="md"
            >
              {running ? 'Importing…' : `Import ${kept.length} game${kept.length === 1 ? '' : 's'}`}
            </Button>
            <Button kind="quiet" onClick={() => setRows(null)} disabled={running}>
              Back to the PGN
            </Button>
            {running && <Spinner size="w-4 h-4" />}
            {badRound.length > 0 && (
              <span className="text-xs text-loss">
                {badRound.length} round{badRound.length === 1 ? '' : 's'} not a number
              </span>
            )}
            {badClock.length > 0 && (
              <span className="text-xs text-loss">
                {badClock.length} clock{badClock.length === 1 ? '' : 's'} not readable. Write it as 90+30
              </span>
            )}
          </div>
        </>
      )}

      {error && <Notice tone="bad">{error}</Notice>}

      {notes.length > 0 && (
        <Notice tone={added.length > 0 ? 'good' : 'neutral'}>
          {notes.map((note, index) => (
            <div key={index}>{note}</div>
          ))}
        </Notice>
      )}

      {added.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-line pt-3">
          {added.map(game => (
            <Link
              key={game.id}
              href={withFrom(`/games/${game.id}?source=upload`, '/settings?tab=import')}
              className={`${LINK} self-start`}
            >
              {game.color === 'white' ? 'White' : 'Black'} vs {game.opponent}
              <span className="text-ink-3">, {Math.ceil(game.moves.length / 2)} moves</span>
            </Link>
          ))}
        </div>
      )}
    </Panel>
  )
}
