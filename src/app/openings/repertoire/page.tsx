'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import ConfirmDelete from '@/components/ConfirmDelete'
import FilterBar from '@/components/FilterBar'
import GameRow from '@/components/GameRow'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import OpeningsTabs from '@/components/OpeningsTabs'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import RepertoireLines from '@/components/RepertoireLines'
import RepertoirePaste from '@/components/RepertoirePaste'
import RepertoirePosition, { type LinkItems } from '@/components/RepertoirePosition'
import Panel from '@/components/Section'
import { LINK } from '@/components/ui'
import { ResultBar, Stat, StatRow } from '@/components/ui/Figures'
import PageHeader from '@/components/ui/PageHeader'
import Segmented from '@/components/ui/Segmented'
import { Notice, Skeleton } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'
import { writeFilters } from '@/lib/dashboard-filters'
import { clearDraft, readDraft, writeDraft } from '@/lib/draft'
import { editRepertoire, getOpenings, getPatterns, getPlayers, getRepertoire, getStudies } from '@/lib/firestore'
import {
  START_FEN,
  drawAt,
  fenAt,
  mainLine,
  mainPath,
  moveLabel,
  sansAlong,
  treeFromMoves,
  type MoveTree,
} from '@/lib/movetree'
import { formatMoves, isParentLine } from '@/lib/opening'
import { gamesAt } from '@/lib/players'
import {
  addLine,
  addTree,
  bookFrom,
  countMoves,
  exitShare,
  keysAlong,
  lineTo,
  lineTree,
  mainFrom,
  removeMove,
  repertoireHref,
  openingsMet,
  setNote,
  tallyBook,
  tallyLine,
  toggleLink,
  unsavedIn,
  type Book,
  type BookLink,
  type BookNote,
  type Repertoire,
} from '@/lib/repertoire'
import { openingDrillHref } from '@/lib/opening-drill'
import { computeStats } from '@/lib/stats'
import { studyOpeningIds } from '@/lib/studies'
import { useBookReadings } from '@/lib/use-repertoire'
import { useSlice } from '@/lib/use-slice'
import { withFrom } from '@/lib/nav'
import {
  COLOR_LABEL,
  type Color,
  type GameRecord,
  type OpeningLine,
  type PatternRecord,
  type PlayerRecord,
  type StudyRecord,
} from '@/types/chess'

/** Comments and drawings not saved yet, by position. */
type Notes = Record<Color, Record<string, BookNote>>
const NO_NOTES: Notes = { white: {}, black: {} }

const GAMES_SHOWN = 5
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

function RepertoireBody({ userId }: { userId: string }) {
  const params = useSearchParams()
  const [color, setColor] = useState<Color>(params.get('color') === 'black' ? 'black' : 'white')
  /** The moves put on the board. Past them it runs on down the main line of the repertoire. */
  const [line, setLine] = useState<string[]>(() =>
    mainLine(treeFromMoves((params.get('line') ?? '').split(',').filter(Boolean))),
  )
  const [ply, setPly] = useState(line.length)
  /** The last line played on the board, so looking at another one does not lose it. */
  const [tried, setTried] = useState<string[]>([])
  const [flipped, setFlipped] = useState(false)

  const [repertoire, setRepertoire] = useState<Repertoire | null>(null)
  const [notes, setNotes] = useState<Notes>(
    () => readDraft<Notes>('repertoire', userId, 'notes', body => Boolean(body && typeof body === 'object'))?.body ?? NO_NOTES,
  )
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [studies, setStudies] = useState<StudyRecord[]>([])
  const [patterns, setPatterns] = useState<PatternRecord[]>([])
  const [players, setPlayers] = useState<PlayerRecord[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pasting, setPasting] = useState(false)
  const [allGames, setAllGames] = useState(false)
  const top = useRef<HTMLDivElement>(null)

  const load = useCallback(() => {
    getRepertoire(userId, { onFresh: setRepertoire }).then(
      found => {
        setRepertoire(found)
        setError(null)
      },
      caught => setError(errorText(caught, 'Could not load your repertoire.')),
    )
  }, [userId])
  useEffect(() => {
    load()
    // what is only linked to or counted costs itself when it cannot be read, and not the page
    getOpenings(userId, { onFresh: setOpenings }).then(setOpenings, () => {})
    getStudies(userId, { onFresh: setStudies }).then(setStudies, () => {})
    getPatterns(userId, { onFresh: setPatterns }).then(setPatterns, () => {})
    getPlayers(userId, { onFresh: setPlayers }).then(setPlayers, () => {})
  }, [userId, load])

  useEffect(() => {
    if (Object.keys({ ...notes.white, ...notes.black }).length > 0) writeDraft('repertoire', userId, 'notes', notes)
    else clearDraft('repertoire', userId, 'notes')
  }, [notes, userId])

  const book: Book = useMemo(() => repertoire?.[color] ?? {}, [repertoire, color])
  const full = useMemo(() => [...line, ...mainFrom(book, keysAlong(line)[line.length])], [book, line])
  const keys = useMemo(() => keysAlong(full), [full])
  const saved = useMemo(() => lineTree(book, full), [book, full])
  const path = mainPath(saved, ply)
  const here = keys[ply]
  const drawn = notes[color][here]?.shapes
  const tree = drawn ? drawAt(saved, path, drawn) : saved
  const isSaved = (at: number) => Boolean(book[keys[at]]?.moves[full[at]])

  /* ------------------------------------------------------------- your games */

  // the colour is the repertoire's, and never a filter to lift
  const [filterAddress] = useState(() => {
    const address = new URLSearchParams(params)
    address.delete('color')
    return address
  })
  const shown = full.slice(0, Math.max(ply, line.length)).join(',')
  const slice = useSlice(userId, { color, ...(shown && { line: shown }) }, filterAddress)
  const { games, scoped, filters, search, positionKeys, changes, routeOf } = slice
  const mine = useMemo(() => scoped.filter(game => game.color === color), [scoped, color])
  const readings = useBookReadings(repertoire, mine, positionKeys)
  const reached = useMemo(() => {
    const out = new Map<string, GameRecord[]>()
    for (const game of mine) {
      for (const key of positionKeys.get(game.id)?.keys() ?? []) {
        if (book[key]) out.set(key, [...(out.get(key) ?? []), game])
      }
    }
    return out
  }, [book, mine, positionKeys])
  const fen = fenAt(tree, path)
  const played = useMemo(
    () => gamesAt(mine, fen, game => positionKeys.get(game.id) ?? new Map()),
    [mine, fen, positionKeys],
  )
  const names = useMemo(
    () => new Map(openings.filter(opening => opening.color !== (color === 'white' ? 'black' : 'white')).flatMap(opening => opening.keys.map(key => [key, opening.name] as const))),
    [openings, color],
  )

  /* -------------------------------------------------------------- moving about */

  function go(next: string[]) {
    setLine(next)
    setPly(next.length)
    setAllGames(false)
  }

  /** A move from the position on the board, tried here until it is saved. */
  function play(next: string[]) {
    go(next)
    setTried(next)
  }

  function switchTo(next: Color) {
    setColor(next)
    setFlipped(false)
    setTried([])
    go([])
  }

  /* ------------------------------------------------------------------ saving */

  /** Writes one change to a colour and shows what the server now holds. */
  async function write(to: Color, edit: (book: Book) => Book): Promise<Book> {
    const saved = await editRepertoire(userId, to, edit)
    setRepertoire(current => current && { ...current, [to]: saved })
    return saved
  }

  async function attempt(edit: (book: Book) => Book, done?: (saved: Book) => void) {
    setBusy(true)
    setError(null)
    try {
      const saved = await write(color, edit)
      done?.(saved)
    } catch (caught) {
      setError(errorText(caught, 'Could not save that. What you were adding is still here.'))
    }
    setBusy(false)
  }

  const added = countMoves(addLine(book, line)) - countMoves(book)
  const written = Object.entries(notes[color]).filter(([key]) => book[key] || keys.includes(key))
  const changed = written.flatMap(([key, note]) => unsavedIn(book[key], note))
  const comments = changed.filter(part => part === 'comment').length
  const drawings = changed.length - comments
  const unsaved = [
    added > 0 && plural(added, 'move'),
    comments > 0 && plural(comments, 'comment'),
    drawings > 0 && plural(drawings, 'drawing'),
  ].filter(part => part !== false)

  const note = (part: BookNote) =>
    setNotes(current => ({ ...current, [color]: { ...current[color], [here]: { ...current[color][here], ...part } } }))

  const save = () =>
    attempt(
      current =>
        written.reduce(
          // only what was changed here, so a comment from another device is not put back
          (out, [key, one]) =>
            setNote(out, key, Object.fromEntries(unsavedIn(book[key], one).map(part => [part, one[part]]))),
          addLine(current, line),
        ),
      saved => {
        setTried([])
        // what was written while it was saving is not in it, so it stays
        setNotes(current => ({
          ...current,
          [color]: Object.fromEntries(
            Object.entries(current[color]).filter(([key, one]) => !saved[key] || unsavedIn(saved[key], one).length > 0),
          ),
        }))
      },
    )

  function drop() {
    const first = full.findIndex((_, at) => !isSaved(at))
    if (added > 0) go(full.slice(0, first))
    setTried([])
    setNotes(current => ({ ...current, [color]: {} }))
  }

  const link = (field: BookLink, id: string) => attempt(current => toggleLink(current, here, field, id))

  const items: LinkItems = useMemo(
    () => ({
      patternIds: patterns.map(one => ({ id: one.id, label: one.name })),
      playerIds: players.map(one => ({ id: one.id, label: one.name })),
    }),
    [patterns, players],
  )

  if (!repertoire) return error ? <LoadError message={error} onRetry={load} /> : <Skeleton rows={6} />

  /** The figures are for the line on the board, as far as it is saved. */
  const within = keys.slice(0, ply + 1).findLastIndex(key => book[key])
  const inside = within > 0
  const tally = tallyBook(
    inside ? (reached.get(keys[within]) ?? []).map(game => readings.get(game.id)) : readings.values(),
  )
  const yoursSoFar = color === 'white' ? Math.ceil(within / 2) : Math.floor(within / 2)
  const further = Math.max(0, Math.round(10 * ((tally.average ?? 0) - yoursSoFar)) / 10)

  const met = openingsMet(openings, color, keys.slice(0, ply + 1))
  // the study of the deepest line first, since that is the one about this position
  const covering = [
    ...new Set(met.toReversed().flatMap(opening => studies.filter(study => studyOpeningIds(study).includes(opening.id)))),
  ]

  const empty = Object.keys(book).length === 0
  const label = ply > 0 ? moveLabel(START_FEN, ply - 1, full[ply - 1], true) : 'The start'
  const yours = (ply % 2 === 0) === (color === 'white')
  const prepared = Object.keys(book[here]?.moves ?? {})
  const next = [
    ...prepared.map(san => ({ san, games: played.next.find(move => move.san === san)?.games ?? [] })),
    ...played.next.filter(move => !prepared.includes(move.san)),
    // most played first, as the filters leave it, and the order they are saved in between equals
  ].sort((a, b) => b.games.length - a.games.length)
  const goes = ply > 0 && isSaved(ply - 1) ? countMoves(book) - countMoves(removeMove(book, keys[ply - 1], full[ply - 1])) : 0
  const lost = tried.length > 0 && countMoves(addLine(book, tried)) > countMoves(book) && !isParentLine(tried, line) && tried.join() !== line.join()

  /** What a tried line runs into: the same position by another order, or a second move of yours. */
  const lastNew = line.findLastIndex((_, at) => !isSaved(at))
  const meets = added > 0 ? (lineTo(book, keys[lastNew + 1]) ?? []) : []
  const firstNew = full.findIndex((_, at) => !isSaved(at))
  const other =
    added > 0 && (firstNew % 2 === 0) === (color === 'white') ? Object.keys(book[keys[firstNew]]?.moves ?? {}) : []

  return (
    <>
      {slice.crumb && (
        <Link href={slice.crumb.href} className={`${LINK} self-start`}>
          Back to {slice.crumb.href.startsWith('/openings/mistakes') ? 'opening mistakes' : slice.crumb.label}
        </Link>
      )}
      <div className="flex items-center gap-3 flex-wrap">
        <Segmented
          label="Which repertoire"
          value={color}
          onChange={switchTo}
          options={(['white', 'black'] as const).map(value => ({
            value,
            label: (
              <>
                <ColorDot color={value} size="w-2.5 h-2.5" />
                {COLOR_LABEL[value]}
              </>
            ),
          }))}
        />
        {!empty && (
          <Button
            kind="default"
            icon="target"
            href={withFrom(openingDrillHref(color, full.slice(0, within)), repertoireHref(color, full.slice(0, ply)))}
            className="ml-auto"
          >
            {inside ? 'Practise from here' : 'Practise'}
          </Button>
        )}
        <Button kind="default" icon="import" onClick={() => setPasting(true)} className={empty ? 'ml-auto' : ''}>
          Import a PGN
        </Button>
      </div>

      {games && <FilterBar {...slice.bar} scoped={mine} colorPicked />}
      {slice.error && <Notice tone="bad">{slice.error}</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}
      {empty ? (
        <Notice>
          Nothing prepared as {COLOR_LABEL[color]} yet. Play your moves on the board and save them, or import a PGN.
        </Notice>
      ) : (
        <section ref={top} className="flex flex-col gap-2 scroll-mt-4">
          <h2 className="text-base font-semibold text-ink">
            {inside ? `From ${moveLabel(START_FEN, within - 1, full[within - 1], true)}` : 'Whole repertoire'}
          </h2>
          {/* the same labels at every move, or a longer one takes a second line and the board jumps */}
          <StatRow>
            <Stat value={tally.games} label="Games" />
            <Stat
              value={
                <span className="whitespace-nowrap">
                  {tally.average ?? 'None'}
                  {inside && tally.games > 0 && (
                    <span className="ml-2 text-sm font-normal text-ink-3">{further} after this</span>
                  )}
                </span>
              }
              label="Book moves a game"
              title="Your own moves, counted from move 1"
            />
            {(['you', 'them'] as const).map(exit => (
              <Stat
                key={exit}
                value={tally.games === 0 ? 'None' : `${exitShare(tally, exit)}%`}
                label={exit === 'you' ? 'You left it first' : 'You had no answer'}
                title={`${tally.exits[exit]} of ${tally.games} games`}
              />
            ))}
            <Stat value={countMoves(bookFrom(book, keys[within]))} label="Moves prepared" />
          </StatRow>
        </section>
      )}

      <div className="grid nav:grid-cols-[minmax(0,30rem)_minmax(0,1fr)] gap-4 items-start">
        <div className="min-w-0">
          <Panel>
            <MoveTreeBoard
              tree={tree}
              path={path}
              onPath={to => {
                setPly(to.length)
                setAllGames(false)
              }}
              onTree={(to: MoveTree, at) => {
                const sans = sansAlong(to, at)
                const known = keysAlong(sans)
                if (sans.every((san, index) => book[known[index]]?.moves[san])) go(sans)
                else play(sans)
              }}
              edits={false}
              // an empty repertoire has no start to keep a drawing on
              onShapes={ply > 0 || !empty ? shapes => note({ shapes }) : undefined}
              orientation={flipped === (color === 'white') ? 'black' : 'white'}
              onFlip={() => setFlipped(!flipped)}
              styleOf={(_, at) => (isSaved(at.length - 1) ? null : { text: 'text-mistake', label: 'Not saved' })}
              footer={
                <>
                  {unsaved.length > 0 && (
                    <Notice
                      tone="warn"
                      action={
                        <>
                          <Button size="sm" onClick={save} busy={busy}>
                            Save
                          </Button>
                          <Button kind="quiet" size="sm" onClick={drop} disabled={busy}>
                            Discard
                          </Button>
                        </>
                      }
                    >
                      <span className="block text-ink">
                        {new Intl.ListFormat('en-GB').format(unsaved)} not saved
                      </span>
                      {meets.length > 0 && (
                        <span className="block">
                          You already reach{' '}
                          {lastNew + 1 === line.length
                            ? 'this position'
                            : `the position after ${moveLabel(START_FEN, lastNew, line[lastNew], true)}`}{' '}
                          by {formatMoves(meets)}.
                        </span>
                      )}
                      {other.length > 0 && (
                        <span className="block">
                          You already play {other.map(san => moveLabel(START_FEN, firstNew, san, true)).join(' and ')} here. Saving keeps both.
                        </span>
                      )}
                    </Notice>
                  )}
                  {(lost || (ply > 0 && !isSaved(ply - 1))) && (
                    <div className="flex items-center gap-1 flex-wrap">
                      {ply > 0 && !isSaved(ply - 1) && (
                        <Button
                          kind="quiet"
                          onClick={() => {
                            setTried([])
                            go(full.slice(0, ply - 1))
                          }}
                        >
                          Take {label} off the board
                        </Button>
                      )}
                      {lost && (
                        <Button kind="quiet" onClick={() => go(tried)}>
                          Back to the line you were trying
                        </Button>
                      )}
                    </div>
                  )}
                </>
              }
            />
          </Panel>
        </div>

        <div className="flex flex-col gap-4 min-w-0">
          <Panel
            flush
            title={yours ? 'Your move' : 'Their move'}
            meta={played.games.length > 0 ? `${plural(played.games.length, 'game')} of yours got here` : 'None of these games got here'}
          >
            {next.length === 0 ? (
              <p className="px-4 nav:px-5 py-4 text-sm text-ink-3">
                {ply === 0 ? 'Play your first move on the board.' : 'This line ends here. Play the next move on the board to carry it on.'}
              </p>
            ) : (
              <div className="divide-y divide-line">
                {next.map(move => {
                  const on = prepared.includes(move.san)
                  const stats = computeStats(move.games)
                  const to = keysAlong([...full.slice(0, ply), move.san])[ply + 1]
                  return (
                    <button
                      key={move.san}
                      type="button"
                      onClick={() => (on ? go : play)([...full.slice(0, ply), move.san])}
                      className="w-full text-left flex items-center gap-3 px-4 nav:px-5 py-2.5 text-sm hover:bg-raised transition-colors"
                    >
                      <span className={`w-20 shrink-0 font-medium ${on ? 'text-ink' : 'text-ink-2'}`}>
                        {moveLabel(START_FEN, ply, move.san, true)}
                      </span>
                      <span className="flex-1 min-w-0 flex gap-1.5 flex-wrap">
                        {on ? (
                          <>
                            <Tag tone="you">Prepared</Tag>
                            <span className="text-ink-3">{tallyLine(tallyBook(move.games.map(game => readings.get(game.id))))}</span>
                          </>
                        ) : book[to] ? (
                          <Tag title="Another move order of yours reaches the same position">Prepared by another order</Tag>
                        ) : yours || prepared.length === 0 ? (
                          <Tag>Not prepared</Tag>
                        ) : (
                          <Tag tone="warn">No answer</Tag>
                        )}
                      </span>
                      {stats.total > 0 && (
                        <>
                          <span className="w-20 max-nav:hidden">
                            <ResultBar wins={stats.wins} draws={stats.draws} losses={stats.losses} />
                          </span>
                          <span className="w-10 text-right text-ink">{stats.score}%</span>
                        </>
                      )}
                      <span className="w-[68px] text-right whitespace-nowrap text-ink-3">
                        {stats.total === 0 ? 'No games' : plural(stats.total, 'game')}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </Panel>

          {(ply > 0 || !empty) && (
            <RepertoirePosition
              key={here}
              title={ply > 0 ? `On ${label}` : 'On the start'}
              actions={
                ply > 0 &&
                isSaved(ply - 1) && (
                  <ConfirmDelete
                    menu={`More for ${label}`}
                    label="Remove from repertoire"
                    ask={`Remove ${label} from your ${COLOR_LABEL[color]} repertoire?`}
                    warning={`${
                      goes === 1
                        ? 'The move goes, with its comment and links.'
                        : `${goes} moves go, this one and what only it leads to, with their comments and links.`
                    } Positions you also reach another way stay.`}
                    confirm="Remove"
                    disabled={busy}
                    onConfirm={() =>
                      attempt(
                        current => removeMove(current, keys[ply - 1], full[ply - 1]),
                        () => {
                          setTried([])
                          go(full.slice(0, ply - 1))
                        },
                      )
                    }
                  />
                )
              }
              position={book[here]}
              comment={notes[color][here]?.comment ?? book[here]?.comment ?? ''}
              onComment={comment => note({ comment })}
              openings={met}
              studies={covering}
              items={items}
              onLink={link}
            />
          )}
        </div>
      </div>

      {!empty && (
        <RepertoireLines
          key={color}
          book={book}
          names={names}
          games={mine}
          reached={reached}
          readings={readings}
          at={full.slice(0, ply)}
          onOpen={sans => {
            go(sans)
            // the list is below the board and its figures, so what it changed may be off the screen
            top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
          }}
        />
      )}

      {ply > 0 && played.games.length > 0 && (
        <Panel flush title="Your games here" meta={plural(played.games.length, 'game')}>
          {(allGames ? played.games : played.games.slice(0, GAMES_SHOWN)).map(game => (
            <GameRow
              key={game.id}
              userId={userId}
              game={game}
              route={routeOf(game)}
              href={withFrom(
                `/games/${game.id}${writeFilters({ ...filters, color })}`,
                repertoireHref(color, full.slice(0, ply), search),
              )}
              change={changes.get(game.id)}
            />
          ))}
          {!allGames && played.games.length > GAMES_SHOWN && (
            <div className="px-4 nav:px-5 py-3 border-t border-line">
              <Button kind="quiet" size="sm" onClick={() => setAllGames(true)}>
                Show all {played.games.length}
              </Button>
            </div>
          )}
        </Panel>
      )}

      {pasting && (
        <RepertoirePaste
          initial={color}
          repertoire={repertoire}
          onClose={() => setPasting(false)}
          onImport={async (to, trees) => {
            await write(to, current => trees.reduce(addTree, current))
            if (to !== color) switchTo(to)
          }}
        />
      )}
    </>
  )
}

export default function RepertoirePage() {
  return (
    <PageShell title="Repertoire" header={false}>
      {user => (
        <>
          <PageHeader title="Openings" sub="The exact moves you play, and how far your games follow them." />
          <OpeningsTabs value="/openings/repertoire" />
          <RepertoireBody userId={user.uid} />
        </>
      )}
    </PageShell>
  )
}
