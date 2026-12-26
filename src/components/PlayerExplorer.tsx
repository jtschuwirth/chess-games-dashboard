'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import ColorDot from '@/components/ColorDot'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import { errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import { Result, ResultBar } from '@/components/ui/Figures'
import Icon from '@/components/ui/Icon'
import Info from '@/components/ui/Info'
import Segmented from '@/components/ui/Segmented'
import { EmptyState, Notice } from '@/components/ui/States'
import { formatTimeControl } from '@/lib/clocks'
import { DAY_MS, formatDate } from '@/lib/days'
import { saveModelGame } from '@/lib/firestore'
import { START_FEN, addLine, emptyTree, fenAt, mainPath, moveLabel, sansAlong, treeFromMoves, type MoveTree, type Path } from '@/lib/movetree'
import { withFrom } from '@/lib/nav'
import { formatMoves, positionKey, type OpeningNode } from '@/lib/opening'
import { gamesAt, gamesByLine, linkedLines, otherSide, prepKeys, toModelGame, type PlayerGame } from '@/lib/players'
import { computeStats } from '@/lib/stats'
import { SOURCE_LABEL, TIME_CLASSES, type Color, type GameRecord, type PlayerKind, type TimeClass } from '@/types/chess'

/** Whose chair you are in: opposite them, or theirs, to see how they play your lines. */
type Seat = 'against' | 'as'

const SINCE = [
  { value: 0, label: 'Any time' },
  { value: 365, label: '1 year' },
  { value: 90, label: '3 months' },
]
const PAGE = 25

const plural = (count: number) => `${count} game${count === 1 ? '' : 's'}`

/** Games of theirs as they look from your chair, keeping the one they came from. */
type Seated = PlayerGame & { theirs: PlayerGame }

type Row = { node: OpeningNode; name: string; key: string; depth: number }

function Score({ games }: { games: GameRecord[] }) {
  const { wins, draws, losses, score } = computeStats(games)
  return (
    <span className="flex items-center gap-2.5 shrink-0">
      <span className="w-20 max-nav:hidden">
        <ResultBar wins={wins} draws={draws} losses={losses} />
      </span>
      <span className="w-12 text-right text-sm font-medium text-ink">{Math.round(score)}%</span>
    </span>
  )
}

/**
 * What one player, or everybody at a tournament, plays in your openings and in any
 * position you put on the board. Every score is for your side of it.
 */
export default function PlayerExplorer({
  userId,
  games,
  mine,
  tree,
  kind,
  from,
  linked = [],
  onLink,
}: {
  userId: string
  games: PlayerGame[]
  /** Your own games, for how each line goes for you. */
  mine: GameRecord[]
  /** Your saved lines. */
  tree: OpeningNode[]
  kind: PlayerKind
  /** This page, for the way back. */
  from: string
  /** The saved lines linked to this player, and the press that links one or takes it off. */
  linked?: string[]
  onLink?: (openingId: string) => void
}) {
  const [seat, setSeat] = useState<Seat>(kind === 'strong' ? 'as' : 'against')
  const [color, setColor] = useState<Color>('white')
  const [classes, setClasses] = useState<TimeClass[]>([])
  const [since, setSince] = useState(0)
  const [now] = useState(() => Date.now())
  const [open, setOpen] = useState<string[]>([])
  const [board, setBoard] = useState<{ tree: MoveTree; path: Path }>(() => ({ tree: emptyTree(), path: [] }))
  const [flipped, setFlipped] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  /** Games kept as model games from here, by game id: the new one's id. */
  const [kept, setKept] = useState<Record<string, string>>({})
  const [keeping, setKeeping] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const many = new Set(games.map(game => game.playerId)).size > 1
  const seated = useMemo<Seated[]>(
    () => games.map(game => ({ ...(seat === 'as' ? game : otherSide(game)), theirs: game })),
    [games, seat],
  )
  const present = TIME_CLASSES.filter(one => games.some(game => game.timeClass === one))
  const shown = useMemo(
    () =>
      seated.filter(
        game =>
          game.color === color &&
          (classes.length === 0 || classes.includes(game.timeClass)) &&
          (since === 0 || game.playedAt >= now - since * DAY_MS),
      ),
    [seated, color, classes, since, now],
  )
  const lines = useMemo(() => gamesByLine(tree, shown), [tree, shown])
  const yours = useMemo(() => gamesByLine(tree, mine.filter(game => game.color === color)), [tree, mine, color])

  const fen = fenAt(board.tree, board.path)
  const at = useMemo(() => gamesAt(shown, fen), [shown, fen])
  const sans = sansAlong(board.tree, board.path)

  const show = (moves: string[], ply = moves.length) => {
    const next = treeFromMoves(moves)
    setBoard({ tree: next, path: mainPath(next, ply) })
    setLimit(PAGE)
  }

  const count = (node: OpeningNode) => lines.get(node.opening.id)?.size ?? 0
  /** A line and what is unfolded under it. `key` is its place, since a linked line is in both lists. */
  const unfold = (node: OpeningNode, name: string, key: string, depth: number): Row[] => [
    { node, name, key, depth },
    ...(open.includes(key) ? list(node.children, key, depth + 1) : []),
  ]
  const list = (nodes: OpeningNode[], under: string, depth: number): Row[] =>
    [...nodes]
      .filter(count)
      .sort((a, b) => count(b) - count(a))
      .flatMap(node => unfold(node, node.opening.name, `${under}/${node.opening.id}`, depth))
  const rows = list(tree, 'all', 0)

  const links = linkedLines(tree, linked)
  // one with no games stays, or there would be nowhere to take it off
  const linksHere = links
    .filter(({ node }) => node.opening.color === 'any' || node.opening.color === color)
    .sort((a, b) => count(b.node) - count(a.node))
  const linkedRows = linksHere.flatMap(({ node, name }) => unfold(node, name, `linked/${node.opening.id}`, 0))
  const linkedGames = new Set(linksHere.flatMap(({ node }) => [...(lines.get(node.opening.id) ?? [])]))

  async function keep(game: Seated) {
    setKeeping(game.id)
    setError(null)
    try {
      const ply = fen === START_FEN ? 0 : (prepKeys(game).get(positionKey(fen)) ?? 0)
      const id = await saveModelGame(userId, toModelGame(game.theirs, ply, Date.now()))
      setKept(all => ({ ...all, [game.id]: id }))
    } catch (caught) {
      setError(errorText(caught, 'Could not keep that game.'))
    } finally {
      setKeeping(null)
    }
  }

  const who = many ? 'them' : (games[0]?.player ?? 'them')

  const drawRow = ({ node: { opening, children }, name, key, depth }: Row) => {
    const reached = [...(lines.get(opening.id) ?? [])]
    const own = [...(yours.get(opening.id) ?? [])]
    const unfolds = children.some(count)
    const on = opening.moves.join(' ') === sans.join(' ')
    const isLinked = linked.includes(opening.id)
    const linkLabel = isLinked ? `Unlink ${name} from ${who}` : `Link ${name} to ${who}`
    return (
      <div
        key={key}
        style={{ paddingLeft: 10 + depth * 18 }}
        className={`flex items-center gap-2 pr-4 ${on ? 'bg-fill-you' : 'hover:bg-raised'}`}
      >
        {unfolds ? (
          <Button
            kind="quiet"
            size="sm"
            icon={open.includes(key) ? 'down' : 'right'}
            aria-expanded={open.includes(key)}
            aria-label={`The lines under ${name}`}
            onClick={() => setOpen(all => (all.includes(key) ? all.filter(one => one !== key) : [...all, key]))}
          />
        ) : (
          <span className="w-7 max-nav:w-9 shrink-0" />
        )}
        <button type="button" onClick={() => show(opening.moves)} className="flex-1 min-w-0 py-2.5 text-left">
          <span className="block text-sm font-medium text-ink">{name}</span>
          <span className="block text-sm text-ink-3">
            {reached.length === 0
              ? 'No games here'
              : `${plural(reached.length)}, ${Math.round((100 * reached.length) / shown.length)}%`}
          </span>
        </button>
        {reached.length > 0 && <Score games={reached} />}
        <span className="w-20 max-nav:w-16 text-right text-sm text-ink-3 whitespace-nowrap" title={`Your own ${plural(own.length)} in this line`}>
          {own.length > 0 ? `You ${Math.round(computeStats(own).score)}%` : 'Not met'}
        </span>
        {onLink && (
          <Button
            kind="quiet"
            size="sm"
            icon={isLinked ? 'check' : 'plus'}
            className={isLinked ? 'text-you!' : ''}
            aria-label={linkLabel}
            title={linkLabel}
            onClick={() => onLink(opening.id)}
          />
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 flex-wrap">
        <Segmented<Seat>
          label="Your chair"
          value={seat}
          onChange={setSeat}
          options={[
            { value: 'against', label: `Playing against ${who}` },
            { value: 'as', label: `Playing as ${who}` },
          ]}
        />
        <Segmented<Color>
          label="Your colour"
          value={color}
          onChange={next => {
            setColor(next)
            setFlipped(false)
            show([])
          }}
          options={(['white', 'black'] as Color[]).map(value => ({
            value,
            label: (
              <>
                <ColorDot color={value} size="w-2.5 h-2.5" />
                {value === 'white' ? 'With White' : 'With Black'}
              </>
            ),
          }))}
        />
        <Segmented label="How recent" value={since} onChange={setSince} options={SINCE} />
        {present.length > 1 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {present.map(one => (
              <Chip
                key={one}
                active={classes.includes(one)}
                onClick={() => setClasses(all => (all.includes(one) ? all.filter(other => other !== one) : [...all, one]))}
              >
                <span className="first-letter:uppercase">{one}</span>
              </Chip>
            ))}
          </div>
        )}
      </div>

      <div className="grid nav:grid-cols-2 gap-4 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          {links.length > 0 && (
            <Panel title="Linked openings" meta={plural(linkedGames.size)} flush>
              {linkedRows.length === 0 ? (
                <EmptyState title="None with this colour">The openings linked here are for the other colour.</EmptyState>
              ) : (
                <div className="max-h-[70dvh] overflow-y-auto divide-y divide-line">{linkedRows.map(drawRow)}</div>
              )}
            </Panel>
          )}
          <Panel
            title="Your openings"
            meta={plural(shown.length)}
            actions={
              <Info label="What these figures are">
                Your saved lines their games reached, by any move order. A line counts the games in its sub-variations too, so it can
                hold more than the board shows for its position. Every score is for your side of the board. The last
                figure is how you have done in the line yourself.
                {onLink && ' The plus links a line to this player, which lists it on its own above.'}
              </Info>
            }
            flush
          >
            {rows.length === 0 ? (
              <EmptyState title="Nothing in common here">
                {shown.length === 0 ? 'No games match. Try the other colour or a longer period.' : 'None of these games reached a line you have saved with this colour.'}
              </EmptyState>
            ) : (
              <div className="max-h-[70dvh] overflow-y-auto divide-y divide-line">
                {rows.map(drawRow)}
              </div>
            )}
          </Panel>
        </div>

        <Panel>
          <div className="w-full max-w-[28rem] mx-auto">
            <MoveTreeBoard
              tree={board.tree}
              path={board.path}
              onPath={path => {
                setBoard(current => ({ ...current, path }))
                setLimit(PAGE)
              }}
              onTree={(next, path) => setBoard({ tree: next, path })}
              edits={false}
              orientation={flipped ? (color === 'white' ? 'black' : 'white') : color}
              onFlip={() => setFlipped(on => !on)}
            />
          </div>
          <div>
            <h3 className="text-sm font-medium text-ink mb-1">
              Played here <span className="font-normal text-ink-3">{plural(at.games.length)}</span>
            </h3>
            {at.next.length === 0 ? (
              <p className="text-sm text-ink-3">None of these games go further from this position.</p>
            ) : (
              <div className="divide-y divide-line">
                {at.next.map(({ san, games: played }) => (
                  <button
                    key={san}
                    type="button"
                    onClick={() => {
                      setBoard(addLine(board.tree, board.path, [san]))
                      setLimit(PAGE)
                    }}
                    className="w-full flex items-center gap-3 py-2 text-left hover:bg-raised"
                  >
                    <span className="w-20 text-sm font-medium text-ink">{moveLabel(START_FEN, sans.length, san, true)}</span>
                    <span className="flex-1 text-sm text-ink-3">
                      {plural(played.length)}, {Math.round((100 * played.length) / at.games.length)}%
                    </span>
                    <Score games={played} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </Panel>
      </div>

      {error && <Notice tone="bad">{error}</Notice>}
      <Panel title="Games from this position" meta={sans.length > 0 ? formatMoves(sans) : plural(at.games.length)} flush>
        {at.games.length === 0 ? (
          <EmptyState title="No games here">Step back a move, or pick one of your openings.</EmptyState>
        ) : (
          at.games.slice(0, limit).map(game => {
            const { theirs } = game
            const rated = (name: string, rating: number | null) => `${name}${rating ? ` (${rating})` : ''}`
            const them = rated(theirs.player, theirs.userRating)
            const other = rated(theirs.opponent, theirs.opponentRating)
            const model = kept[game.id]
            return (
              <div key={`${theirs.playerId}:${game.id}`} className="flex items-center gap-3 px-4 nav:px-5 py-2.5 border-t border-line first:border-t-0 hover:bg-raised">
                <Result result={game.result} />
                <button
                  type="button"
                  onClick={() => {
                    const ply = sans.length === 0 ? 0 : (prepKeys(game).get(positionKey(fen)) ?? 0)
                    show(game.moves, ply)
                  }}
                  title="Put this game on the board"
                  className="flex-1 min-w-0 text-left"
                >
                  <span className="block text-sm font-medium text-ink truncate">
                    {theirs.color === 'white' ? `${them} against ${other}` : `${other} against ${them}`}
                  </span>
                  <span className="block text-sm text-ink-3 truncate">
                    {[
                      theirs.openingName,
                      [theirs.timeClass, theirs.timeControl && formatTimeControl(theirs.timeControl)].filter(Boolean).join(' '),
                      `${Math.ceil(game.moves.length / 2)} moves`,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </button>
                <span className="text-sm text-ink-3 whitespace-nowrap max-nav:hidden">
                  {theirs.id.startsWith('model_') ? new Date(theirs.playedAt).getUTCFullYear() : formatDate(theirs.playedAt)}
                </span>
                {theirs.href ? (
                  <Button kind="quiet" size="sm" icon="right" href={withFrom(theirs.href, from)} aria-label="Open this game" title="Open this game" />
                ) : (
                  <>
                    {model ? (
                      <Link href={withFrom(`/models/${model}`, from)} className="inline-flex items-center gap-1 text-sm text-you hover:underline">
                        <Icon name="check" size="w-3.5 h-3.5" />
                        Kept
                      </Link>
                    ) : (
                      <Button
                        kind="quiet"
                        size="sm"
                        icon="crown"
                        disabled={keeping !== null}
                        onClick={() => keep(game)}
                        aria-label="Keep as a model game"
                        title="Keep as a model game"
                      />
                    )}
                    <Button kind="quiet" size="sm" icon="external" href={theirs.url} external aria-label={`On ${SOURCE_LABEL[theirs.source]}`} title={`On ${SOURCE_LABEL[theirs.source]}`} />
                  </>
                )}
              </div>
            )
          })
        )}
        {at.games.length > limit && (
          <div className="px-5 py-3 border-t border-line">
            <Button kind="default" size="sm" onClick={() => setLimit(count => count + PAGE)}>
              Show more
            </Button>
          </div>
        )}
      </Panel>
    </div>
  )
}
