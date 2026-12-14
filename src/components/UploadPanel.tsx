'use client'

import { useState } from 'react'
import Link from 'next/link'
import Chip from '@/components/Chip'
import { Spinner } from '@/components/PageShell'
import { formatTimeControl, parseControlInput } from '@/lib/clocks'
import { saveGames } from '@/lib/firestore'
import { withFrom } from '@/lib/nav'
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

const SIDES: { value: UploadSide; label: string }[] = [
  { value: 'detect', label: 'Work it out' },
  { value: 'white', label: 'I am White' },
  { value: 'black', label: 'I am Black' },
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
  onUploaded,
}: {
  userId: string
  profile: UserProfile
  onUploaded: (added: GameRecord[]) => void
}) {
  const [pgn, setPgn] = useState('')
  /** What was pasted past the cap, put back in the box once these are in. */
  const [leftOver, setLeftOver] = useState('')
  const [side, setSide] = useState<UploadSide>('detect')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [allClock, setAllClock] = useState('')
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
      })
    })

    // in the order they were played: by day, then by round
    setRows(read.sort((a, b) => a.game.playedAt - b.game.playedAt))
    if (pasted.length > MAX_GAMES) {
      warnings.unshift(
        `Only the first ${MAX_GAMES} of ${pasted.length} games. The rest will be in the box after you import these.`,
      )
    }
    setNotes(read.length === 0 && warnings.length === 0 ? ['Nothing to read — paste a PGN first.'] : warnings)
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
        const day = row.date ? noonOf(row.date) : row.game.playedAt
        const rest = { ...row.game }
        delete rest.round
        return {
          ...rest,
          ...(round === undefined ? {} : { round }),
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
    <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col gap-5">
      <div>
        <h2 className="font-semibold">Upload games</h2>
        <p className="text-sm text-zinc-500 mt-0.5">
          One game or a file of them — a lichess study export works. Read it, check the
          table, then import.
        </p>
      </div>

      {rows === null ? (
        <>
          <div className="flex flex-col gap-2">
            <span className="text-xs uppercase tracking-wide text-zinc-500">Which side are you</span>
            <div className="flex gap-2 flex-wrap">
              {SIDES.map(option => (
                <Chip
                  key={option.value}
                  active={side === option.value}
                  onClick={() => setSide(option.value)}
                  title={
                    option.value === 'detect'
                      ? 'Your linked usernames, then the name in most of the games, then the way a study was turned'
                      : undefined
                  }
                >
                  {option.label}
                </Chip>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs uppercase tracking-wide text-zinc-500">PGN</span>
              <label className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer underline decoration-zinc-700">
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
              value={pgn}
              onChange={event => setPgn(event.target.value)}
              rows={6}
              placeholder={'[Event "Club night"]\n[White "me"]\n[Black "someone"]\n\n1. e4 c6 2. d4 d5 …'}
              className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600 resize-y"
            />
          </div>

          <div>
            <Button
              onClick={read}
              disabled={pgn.trim().length === 0}
              size="md"
            >
              Read
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs uppercase tracking-wide text-zinc-500">Clock for all</span>
            <input
              value={allClock}
              onChange={event => setAllClock(event.target.value)}
              placeholder="90+30"
              className="w-24 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-sm text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600"
            />
            <button
              onClick={() => setRows(current => current && current.map(row => ({ ...row, clock: allClock })))}
              disabled={allClock.trim() !== '' && parseControlInput(allClock) === null}
              className="text-xs text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
            >
              Apply
            </button>
            <span className="text-xs text-zinc-600">minutes + seconds increment</span>
          </div>

          <div className="-mx-5 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-zinc-500 text-left">
                  <th className="pl-5 pr-2 py-2 font-normal">Date</th>
                  <th className="px-2 py-2 font-normal">Round</th>
                  <th className="px-2 py-2 font-normal">Opponent</th>
                  <th className="px-2 py-2 font-normal">You</th>
                  <th className="px-2 py-2 font-normal">Result</th>
                  <th className="px-2 py-2 font-normal text-right">Moves</th>
                  <th className="px-2 py-2 font-normal">Clock</th>
                  <th className="pl-2 pr-5 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const { game } = row
                  const clockBad = row.clock.trim() !== '' && parseControlInput(row.clock) === null
                  return (
                    <tr
                      key={index}
                      className={`border-t border-zinc-800 ${row.keep ? '' : 'opacity-35'}`}
                    >
                      <td className="pl-5 pr-2 py-1.5">
                        <input
                          type="date"
                          value={row.date}
                          onChange={event => patchRow(index, { date: event.target.value })}
                          title={row.date ? undefined : 'The PGN says no date — it would be filed under today'}
                          className={`bg-zinc-950 border rounded px-1.5 py-0.5 text-xs text-zinc-200 outline-none ${
                            row.date ? 'border-zinc-800' : 'border-amber-700'
                          }`}
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          value={row.round}
                          onChange={event => patchRow(index, { round: event.target.value })}
                          inputMode="numeric"
                          placeholder="—"
                          aria-label="Round"
                          className={`w-12 bg-zinc-950 border rounded px-1.5 py-0.5 text-xs text-zinc-200 tabular-nums outline-none placeholder:text-zinc-600 ${
                            row.round.trim() === '' || roundOf(row.round) !== undefined
                              ? 'border-zinc-800 focus:border-zinc-600'
                              : 'border-red-600'
                          }`}
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          value={row.opponent}
                          onChange={event => patchRow(index, { opponent: event.target.value })}
                          placeholder="opponent?"
                          aria-label="Opponent"
                          className={`w-44 bg-zinc-950 border rounded px-1.5 py-0.5 text-xs text-zinc-200 outline-none placeholder:text-zinc-600 ${
                            row.opponent.trim() ? 'border-zinc-800 focus:border-zinc-600' : 'border-amber-700'
                          }`}
                        />
                        <span className="block text-xs text-zinc-600 truncate max-w-xs">
                          {game.opponentRating !== null ? `${game.opponentRating} · ` : ''}
                          {game.openingName && game.openingName !== '?' ? game.openingName : ''}
                        </span>
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="flex gap-1">
                          {(['white', 'black'] as const).map(color => (
                            <Chip key={color} active={game.color === color} onClick={() => turn(index, color)}>
                              {color === 'white' ? 'White' : 'Black'}
                            </Chip>
                          ))}
                        </div>
                      </td>
                      <td
                        className={`px-2 py-1.5 ${
                          game.result === 'win' ? 'text-emerald-400' : game.result === 'loss' ? 'text-red-400' : 'text-zinc-400'
                        }`}
                      >
                        {game.result}
                      </td>
                      <td className="px-2 py-1.5 text-right text-zinc-400 tabular-nums">
                        {Math.ceil(game.moves.length / 2)}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          value={row.clock}
                          onChange={event => patchRow(index, { clock: event.target.value })}
                          placeholder="none"
                          className={`w-20 bg-zinc-950 border rounded px-1.5 py-0.5 text-xs text-zinc-200 outline-none placeholder:text-zinc-600 ${
                            clockBad ? 'border-red-600' : 'border-zinc-800 focus:border-zinc-600'
                          }`}
                        />
                      </td>
                      <td className="pl-2 pr-5 py-1.5 text-right">
                        <button
                          onClick={() => patchRow(index, { keep: !row.keep })}
                          className="text-xs text-zinc-500 hover:text-zinc-200"
                          title={row.keep ? 'Leave this game out' : 'Bring it back'}
                        >
                          {row.keep ? '✕' : 'undo'}
                        </button>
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
            <button onClick={() => setRows(null)} disabled={running} className="text-sm text-zinc-400 hover:text-zinc-200">
              Back to the PGN
            </button>
            {running && <Spinner size="w-4 h-4" />}
            {badRound.length > 0 && (
              <span className="text-xs text-red-400">
                {badRound.length} round{badRound.length === 1 ? '' : 's'} not a number
              </span>
            )}
            {badClock.length > 0 && (
              <span className="text-xs text-red-400">
                {badClock.length} clock{badClock.length === 1 ? '' : 's'} not readable — write it as 90+30
              </span>
            )}
          </div>
        </>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}

      {notes.length > 0 && (
        <ul className="flex flex-col gap-1">
          {notes.map((note, index) => (
            <li key={index} className="text-xs text-zinc-500">
              {note}
            </li>
          ))}
        </ul>
      )}

      {added.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-zinc-800 pt-3">
          {added.map(game => (
            <Link
              key={game.id}
              href={withFrom(`/games/${game.id}?source=upload`, '/uploads')}
              className="text-sm text-zinc-300 hover:text-white underline decoration-zinc-700 hover:decoration-zinc-400"
            >
              {game.color === 'white' ? 'White' : 'Black'} vs {game.opponent}
              <span className="text-zinc-600"> · {game.moves.length} half-moves</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}
