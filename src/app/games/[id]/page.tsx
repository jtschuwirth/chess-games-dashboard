'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { AnalysedBoard, AnalysisSettingsButton } from '@/components/BoardAnalysis'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import AddToDrills from '@/components/AddToDrills'
import CurrentMovePanel from '@/components/CurrentMovePanel'
import EvalGraph from '@/components/EvalGraph'
import Modal from '@/components/Modal'
import MoveList from '@/components/MoveList'
import OpeningRoute from '@/components/OpeningRoute'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import PlayFromHere from '@/components/PlayFromHere'
import PlayerTags from '@/components/PlayerTags'
import RepertoirePanel from '@/components/RepertoirePanel'
import ReviewEditor from '@/components/ReviewEditor'
import Panel from '@/components/Section'
import UploadDetails from '@/components/UploadDetails'
import { Delta } from '@/components/ui/Figures'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Skeleton } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'
import GameWrittenTag from '@/components/GameWrittenTag'
import { isStale, opponentMoves } from '@/lib/analysis'
import { onAnalysed, withAnalysed } from '@/lib/analysis-queue'
import { replayGame } from '@/lib/board'
import { branchLine, branchSources, gameTree, type BranchSource } from '@/lib/game-tree'
import { formatDate } from '@/lib/days'
import { isUnnamed } from '@/lib/upload'
import {
  addLine,
  emptyTree,
  fenAt,
  fromPgn,
  mainPath,
  nodeAt,
  nodesAlong,
  pathOfLine,
  playAt,
  removeAt,
  sansAlong,
  toPgn,
  treeChanged,
  treeFromMoves,
  type MoveTree,
  type Path,
} from '@/lib/movetree'
import { backTarget, readFrom, withFrom } from '@/lib/nav'
import { useBookReadings, useRepertoire } from '@/lib/use-repertoire'
import {
  alignClocks,
  formatClock,
  formatTimeControl,
  longestThinks,
  thinkPerPly,
  type LongThink,
} from '@/lib/clocks'
import { readFilters, writeFilters } from '@/lib/dashboard-filters'
import { getGame, getGames, getOpenings, getPatterns, getTagGroups, savePracticeGame, saveVariations } from '@/lib/firestore'
import { ratingChanges } from '@/lib/rating-change'
import { buildOpeningTree, openingRoute, routeSteps } from '@/lib/opening'
import { patternTags } from '@/lib/pattern'
import { positionKeyMap, scopeGames } from '@/lib/scope'
import {
  hasReview,
  isFault,
  reviewedPlies,
  trainableMistakes,
} from '@/lib/review'
import { DEFAULT_TAG_GROUPS, tagName, type TagGroup } from '@/lib/tags'
import { endingWord } from '@/lib/termination'
import { withTry } from '@/lib/practice'
import { SOURCE_LABEL } from '@/types/chess'
import type { Color, GameRecord, GameResult, GameReview, OpeningLine, PatternRecord } from '@/types/chess'

const RESULT_TITLE: Record<GameResult, string> = { win: 'Win against', loss: 'Loss to', draw: 'Draw with' }

interface Neighbours {
  previous: GameRecord | null
  next: GameRecord | null
  /** The next game in the slice you have not taken apart yet. */
  nextUnreviewed: GameRecord | null
  /** This game's place in the slice, 1-based. Null when the filters exclude it. */
  position: number | null
  total: number
}

/** One side of the board: who, their rating, and their clock at the position shown. */
function Player({ color, name, rating, clock }: { color: Color; name: string; rating: number | null; clock: number | null }) {
  return (
    <div className="flex items-center gap-2.5 h-[30px] text-base">
      <ColorDot color={color} size="w-2.5 h-2.5" />
      <span className="font-semibold text-ink truncate">{name}</span>
      {rating !== null && <span className="text-ink-3">{rating}</span>}
      {clock !== null && (
        <span className="ml-auto px-2 py-0.5 rounded-tag bg-inset font-semibold text-ink">{formatClock(clock)}</span>
      )}
    </div>
  )
}

function GameBody({ userId, gameId }: { userId: string; gameId: string }) {
  const searchParams = useSearchParams()
  const [games, setGames] = useState<GameRecord[] | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [patterns, setPatterns] = useState<PatternRecord[]>([])
  const [vocabulary, setVocabulary] = useState<TagGroup[]>(DEFAULT_TAG_GROUPS)
  const [missing, setMissing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  /**
   * Where you moved the board to, as the moves leading there, or null until you move it
   * yourself — which is what lets the board open on the move worth looking at.
   *
   * Moves rather than node ids, because saving the review or the lines replaces the game
   * and the tree is rebuilt with fresh ids: a path of the old ids pointed at nothing and
   * the board fell back to the start. Moves survive the rebuild.
   */
  const [movedSans, setMovedSans] = useState<string[] | null>(null)
  /** A move double-clicked in the list, for the review to ask what to write about it. */
  const [asked, setAsked] = useState<number | null>(null)
  /** A variation double-clicked there, waiting to be told which kind of line it is. */
  const [askedLine, setAskedLine] = useState<{ ply: number; line: string[] } | null>(null)
  /** A saved move off the game, waiting for a yes before it is removed. */
  const [removing, setRemoving] = useState<string[] | null>(null)
  const [flipped, setFlipped] = useState(false)
  /**
   * The tree as you have edited it, against the game it was built from.
   *
   * Held beside the derived tree rather than replacing it, and keyed by the game, so
   * loading a different game cannot show you the last one's branches — the same shape
   * as a draft, without an effect writing state back during a render.
   */
  const [edited, setEdited] = useState<{ gameId: string; tree: MoveTree } | null>(null)
  const [savingLines, setSavingLines] = useState(false)

  /** The dashboard's filters ride along in the URL, so Back lands where you left. */
  const search = useMemo(() => writeFilters(readFilters(searchParams)), [searchParams])
  /*
    The filters *and* where you came from, for the links that walk the slice. Newer,
    Older and Next unreviewed stay inside the same visit, so dropping the `from` on one
    of them would quietly turn Back into Dashboard half way along a list you opened from
    the uploads page.
  */
  const trail = useMemo(() => {
    const from = readFrom(searchParams.get('from'))
    return from ? withFrom(search, from) : search
  }, [search, searchParams])
  const filters = useMemo(() => readFilters(searchParams), [searchParams])

  /** State only moves in the callbacks: setting it synchronously here would cascade. */
  const load = useCallback(
    (options?: { fresh: true }) =>
      Promise.all([
        getGames(userId, options),
        getOpenings(userId, options),
        getPatterns(userId, options),
        // read from the same user document the games already waited on, so it costs
        // nothing beyond the promise
        getTagGroups(userId),
      ])
        .then(([loadedGames, loadedOpenings, loadedPatterns, loadedTags]) => {
          setGames(loadedGames)
          setOpenings(loadedOpenings)
          setPatterns(loadedPatterns)
          setVocabulary(loadedTags)
          setLoadError(null)
        })
        .catch(caught => {
          setLoadError(errorText(caught, 'Could not load this game from Firestore.'))
        }),
    [userId],
  )

  useEffect(() => {
    load()
  }, [load])

  const game = games?.find(entry => entry.id === gameId) ?? null

  /** A game missing from the cached collection is worth one read, of that game, before giving up. */
  useEffect(() => {
    if (games === null || game || missing) return

    let cancelled = false
    getGame(userId, gameId)
      .then(found => {
        if (cancelled) return
        if (found) setGames([...games, found].sort((a, b) => b.playedAt - a.playedAt))
        else setMissing(true)
      })
      .catch(caught => {
        if (!cancelled) setLoadError(errorText(caught, 'Could not read that game.'))
      })

    return () => {
      cancelled = true
    }
  }, [games, game, missing, userId, gameId])

  const replay = useMemo(() => replayGame(game?.moves ?? []), [game])

  /** Where the board opens: the first move the review names, else the engine's worst find. */
  const askedPly = Number(searchParams.get('ply') ?? NaN)
  const openingPly = useMemo(() => {
    // a link that names the move, which is how a drill comes back to it
    if (Number.isInteger(askedPly) && askedPly >= 0 && askedPly < (game?.moves.length ?? 0)) return askedPly
    const reviewed = game?.review?.mistakes.map(mistake => mistake.ply) ?? []
    if (reviewed.length > 0) return Math.min(...reviewed)

    const worst = [...(game?.analysis?.moves ?? [])]
      .filter(move => move.tag === '??' || move.tag === '?')
      .sort((a, b) => b.cpLoss - a.cpLoss)[0]

    return worst?.ply ?? -1
  }, [game, askedPly])

  /**
   * The game, your saved variations and the review's lines, as one tree.
   *
   * Everything on this page reads it: the board, the move list, the controls. The
   * edited copy wins while it belongs to this game.
   */
  const derived = useMemo(() => (game ? gameTree(game) : emptyTree()), [game])
  const moveTree = edited && edited.gameId === game?.id ? edited.tree : derived

  const sources = useMemo(
    () => (game ? branchSources(game, moveTree) : new Map<string, BranchSource>()),
    [game, moveTree],
  )

  const unsavedLines = useMemo(
    () => Boolean(game && edited?.gameId === game.id && treeChanged(moveTree, derived)),
    [moveTree, derived, edited, game],
  )

  /** Where the board opens, as a path: the move worth looking at, on the main line. */
  const openingPath = useMemo(
    () => mainPath(moveTree, openingPly + 1),
    [moveTree, openingPly],
  )

  /** A path read against `tree` — the current one unless a move just grew a new one. */
  const setMoved = useCallback(
    (next: Path, tree: MoveTree = moveTree) => setMovedSans(sansAlong(tree, next)),
    [moveTree],
  )
  const moved = useMemo(
    () => (movedSans ? pathOfLine(moveTree, movedSans) : null),
    [moveTree, movedSans],
  )
  const path = moved ?? openingPath
  /** The moves that reach the position on the board, down whichever line it is on. */
  const boardLine = useMemo(() => sansAlong(moveTree, path), [moveTree, path])
  /** The last position on it where it was your move: with a mistake of yours on the board, the one before it. */
  const drillLine = useMemo(() => {
    const yours = boardLine.length % 2 === (game?.color === 'black' ? 1 : 0)
    return yours ? boardLine : boardLine.slice(0, -1)
  }, [boardLine, game?.color])
  const onLine = useMemo(
    () => mainPath(moveTree, path.length).join('/') === path.join('/'),
    [moveTree, path],
  )

  /**
   * The ply on the board when it is following the game, and -1 otherwise.
   *
   * Everything that is about the game as played — the clock, the stored evaluation,
   * the highlighted row — asks this, and gets nothing while you are off in a branch.
   * That was already the rule; it used to be spelled `!variation`.
   */
  const cursor = onLine ? path.length - 1 : -1
  /** A move you added: off the game, or played on after its last move. */
  const addedMove = !onLine || path.length > replay.plies.length

  /**
   * One move along whichever line you are standing on.
   *
   * Forward follows the first child, which inside a branch is that branch and on the
   * game is the game. Back is one node up, which walks out of a variation into the
   * move it replaced — the behaviour the old `Variation` object spelled out by hand,
   * now just what a path is.
   */
  const step = useCallback(
    (delta: number) => {
      if (delta < 0) {
        setMoved(path.slice(0, -1))
        return
      }

      const children =
        path.length === 0 ? moveTree.children : (nodeAt(moveTree, path)?.children ?? [])
      const next = children[0]
      if (next) setMoved([...path, next.id])
    },
    [moveTree, path, setMoved],
  )

  /** Arrow keys step through the game, unless you are typing in the review. */
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return

      if (event.key === 'ArrowLeft') step(-1)
      else if (event.key === 'ArrowRight') step(1)
      else if (event.key === 'Home') setMoved([])
      else if (event.key === 'End') setMoved(mainPath(moveTree, replay.plies.length))
      else return

      event.preventDefault()
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, replay.plies.length, moveTree, setMoved])

  /**
   * Seconds spent on each ply, both sides, where the game carries clock readings.
   *
   * `thinkPerPly` rather than the four steps written out again: it exists precisely
   * because getting a think time off a game has a trap in each of them, and this page
   * was the fourth copy of them.
   */
  const spentByPly = useMemo(() => {
    const map = new Map<number, number>()
    const spent = game ? thinkPerPly(game) : null
    spent?.forEach((seconds, index) => map.set(index, seconds))
    return map
  }, [game])

  /** The moves you spent longest on — the clock's own marks, beside the engine's. */
  const thinks = useMemo(() => {
    const map = new Map<number, LongThink>()
    if (game) for (const think of longestThinks(game)) map.set(think.ply, think)
    return map
  }, [game])

  const remainingByPly = useMemo(() => {
    const map = new Map<number, number>()
    if (!game?.clocks) return map

    const clocks = alignClocks(game.clocks, game.moves.length)
    clocks?.forEach((seconds, index) => map.set(index, Math.round(seconds)))
    return map
  }, [game])

  const engineTags = useMemo(() => {
    const map = new Map<number, string>()
    for (const move of game?.analysis?.moves ?? []) {
      if (isFault(move.tag)) map.set(move.ply, move.tag)
    }
    return map
  }, [game])

  /**
   * What their replies were worth, by ply.
   *
   * The first pass only evaluates your own moves, so a move of theirs had no numbers
   * under the board and the readout went blank on every other move. It does have
   * numbers: their reply sits bracketed between your `cpAfter` and your next
   * `cpBefore`, both already in your frame, which is exactly what `opponentMoves`
   * reads out. Nothing extra is evaluated and nothing extra is stored.
   *
   * Their last reply has no move of yours after it to be bracketed by, so it has no
   * reading — the one move of the game that still shows nothing.
   */
  const theirs = useMemo(
    () => new Map(game ? opponentMoves(game).map(move => [move.ply, move]) : []),
    [game],
  )

  /** The next move along the line you are standing on, which is what `›` follows. */
  const forward = useMemo(() => {
    const children =
      path.length === 0 ? moveTree.children : (nodeAt(moveTree, path)?.children ?? [])
    return children[0] ?? null
  }, [moveTree, path])

  /**
   * Which line a move is on: blue for one your review or a note proposes, plain for one you
   * played out on the board.
   */
  const styleOf = useCallback(
    (node: { id: string }) => {
      const from = sources.get(node.id)
      if (from === 'review') return { text: 'text-you', label: 'From your review' }
      if (from === 'note') return { text: 'text-you', label: 'From a note on this move' }
      if (from === 'yours') return { text: 'text-ink', label: 'A line you played out' }
      return null
    },
    [sources],
  )

  /**
   * Keeps the variations on the game. Written as PGN with brackets, so it pastes
   * into any board — and the whole game goes with them, since a branch with nothing
   * to hang off is not something anyone can read.
   */
  const saveLines = useCallback(async () => {
    if (!game) return
    setSavingLines(true)
    try {
      const pgn = toPgn(moveTree)
      await saveVariations(userId, game.id, pgn)
      setGames(current =>
        (current ?? []).map(entry =>
          entry.id === game.id ? { ...entry, variationsPgn: pgn } : entry,
        ),
      )
      setEdited(null)
    } catch (caught) {
      setLoadError(errorText(caught, 'Could not save those lines.'))
    } finally {
      setSavingLines(false)
    }
  }, [game, moveTree, userId])

  /**
   * Takes a move you added off the board, with everything after it. The saved lines are
   * written at once and without your other unsaved ones, or the move came back on reload.
   */
  const dropMove = useCallback(
    async (sans: string[]) => {
      if (!game) return
      const without = (tree: MoveTree) => {
        const at = pathOfLine(tree, sans)
        return at ? removeAt(tree, at) : tree
      }
      try {
        const saved = game.variationsPgn ? fromPgn(game.variationsPgn) : null
        if (saved && pathOfLine(saved, sans)) {
          const left = without(saved)
          const branches = treeChanged(left, treeFromMoves(game.moves))
          const pgn = toPgn(left)
          await saveVariations(userId, game.id, pgn, branches)
          setGames(current =>
            (current ?? []).map(entry =>
              entry.id === game.id ? { ...entry, variationsPgn: branches ? pgn : undefined } : entry,
            ),
          )
        }
        setEdited(current =>
          current?.gameId === game.id ? { ...current, tree: without(current.tree) } : current,
        )
        setMovedSans(sans.slice(0, -1))
      } catch (caught) {
        setLoadError(errorText(caught, 'Could not remove that move.'))
      }
    },
    [game, userId],
  )

  // every ply the review speaks about, including the ones an entry covers as repeats
  const reviewed = useMemo(() => reviewedPlies(game?.review), [game])

  const tree = useMemo(() => buildOpeningTree(openings), [openings])

  /** One replay of every game, kept off the filter path so changing a filter is cheap. */
  const keys = useMemo(() => positionKeyMap(games ?? []), [games])

  const repertoire = useRepertoire(userId)
  const alone = useMemo(() => (game ? [game] : []), [game])
  const reading = useBookReadings(repertoire, alone, keys).get(gameId)

  const route = useMemo(() => {
    if (!game) return []
    return routeSteps(openingRoute(tree, game, keys.get(game.id) ?? new Map()))
  }, [tree, game, keys])

  /**
   * Where this game sits in the slice the dashboard was showing, so a review session
   * can walk the branch it filtered to without going back to the list each time.
   */
  const neighbours = useMemo<Neighbours>(() => {
    const none: Neighbours = {
      previous: null,
      next: null,
      nextUnreviewed: null,
      position: null,
      total: 0,
    }
    if (!games || !game) return none

    const scoped = scopeGames(games, tree, keys, filters)
    const index = scoped.findIndex(entry => entry.id === game.id)
    if (index === -1) return { ...none, total: scoped.length }

    return {
      previous: index > 0 ? scoped[index - 1] : null,
      next: index < scoped.length - 1 ? scoped[index + 1] : null,
      nextUnreviewed: scoped.slice(index + 1).find(entry => !hasReview(entry)) ?? null,
      position: index + 1,
      total: scoped.length,
    }
  }, [games, game, tree, keys, filters])

  /** Your patterns, as tags, so a mistake can point at the idea you should have used. */
  const patternTagList = useMemo(() => patternTags(patterns), [patterns])

  function applyReview(review: GameReview | null) {
    setGames(prev =>
      (prev ?? []).map(entry =>
        entry.id === gameId
          ? ({ ...entry, review: review ?? undefined } as GameRecord)
          : entry,
      ),
    )
  }

  /**
   * An analysis the queue finished, which may well be a game queued from the list and
   * then opened to read while it waited — so this page follows the queue rather than
   * only the button in its own panel.
   */
  useEffect(
    () =>
      onAnalysed(result => setGames(prev => (prev ?? []).map(entry => withAnalysed(entry, result)))),
    [],
  )

  function applyAnalysed(updated: GameRecord) {
    setGames(prev => (prev ?? []).map(entry => (entry.id === updated.id ? updated : entry)))
  }

  const change = useMemo(() => ratingChanges(games ?? []).get(gameId), [games, gameId])
  const [editing, setEditing] = useState(false)
  const crumb = backTarget(searchParams.get('from'), { href: `/games${search}`, label: 'Games' }, search)

  if (loadError) {
    return (
      <>
        <PageHeader title="Game" crumb={crumb} />
        <LoadError
          message={loadError}
          onRetry={() => {
            setLoadError(null)
            load()
          }}
        />
      </>
    )
  }

  if (games === null || (!game && !missing)) return <Skeleton rows={8} />

  if (!game) {
    return (
      <>
        <PageHeader title="Game" crumb={crumb} />
        <Panel>
          <EmptyState title="That game is not here" action={<Button href="/games">See your games</Button>}>
            It is not in your collection. It may have been deleted, or belong to another account.
          </EmptyState>
        </Panel>
      </>
    )
  }

  const other: Color = game.color === 'white' ? 'black' : 'white'
  const orientation = flipped ? other : game.color
  /** The move on the board, whichever line it is on. */
  const standing = nodesAlong(moveTree, path).slice(-1)[0] ?? null
  const fen = fenAt(moveTree, path)
  const analysed = game.analysis
  const shownMove = analysed?.moves.find(move => move.ply === cursor)
  /** What the position on the board was worth to you, where the first pass read it. */
  const standingCp = onLine ? (shownMove?.cpAfter ?? theirs.get(cursor)?.cpAfter ?? null) : null

  /** A side's clock at the position shown: its reading after the last move it made. */
  const clockOf = (color: Color) => {
    if (!onLine) return null
    for (let ply = cursor; ply >= 0; ply--) {
      if (replay.plies[ply]?.color === color) return remainingByPly.get(ply) ?? null
    }
    return null
  }
  const player = (color: Color) => (
    <Player
      color={color}
      name={color === game.color ? 'You' : game.opponent}
      rating={color === game.color ? game.userRating : game.opponentRating}
      clock={clockOf(color)}
    />
  )

  const ending = endingWord(game)
  const place = neighbours.position ? `Game ${neighbours.position} of ${neighbours.total} in this list` : undefined
  const walk = (to: GameRecord | null, icon: 'back' | 'forward', label: string) => (
    <Button
      kind="default"
      icon={icon}
      aria-label={label}
      title={[label, place].filter(Boolean).join('. ')}
      {...(to ? { href: `/games/${to.id}${trail}` } : { disabled: true })}
    />
  )
  const stepper = 'flex-1 px-0!'

  return (
    <>
      <PageHeader
        crumb={crumb}
        trail={
          route.length > 0 ? <OpeningRoute steps={route} className="" /> : <span>{game.openingName ?? 'Unknown opening'}</span>
        }
        title={`${RESULT_TITLE[game.result]} ${isUnnamed(game.opponent) ? 'an unnamed opponent' : game.opponent}`}
        tags={
          <>
            <GameWrittenTag game={game} />
            <PlayerTags userId={userId} game={game} from={`/games/${game.id}${search}`} />
            {analysed && isStale(game) && (
              <Tag tone="warn" title={`Analysed at depth ${analysed.depth}`}>
                Old analysis
              </Tag>
            )}
          </>
        }
        sub={
          <span className="text-sm">
            {[
              formatDate(game.playedAt),
              game.round !== undefined && `round ${game.round}`,
              game.timeControl ? `${formatTimeControl(game.timeControl)} ${game.timeClass}` : 'no clock',
              SOURCE_LABEL[game.source],
              game.ratingList && `${game.ratingList} rated`,
              ending,
            ]
              .filter(Boolean)
              .join(', ')}
            {change && (
              <span
                title={
                  change.origin === 'derived'
                    ? 'Worked out from the rating after the game before it, on the same site and speed'
                    : undefined
                }
              >
                . Rating {game.userRating} <Delta value={change.delta} />
              </span>
            )}
          </span>
        }
        actions={
          <>
            {game.source === 'upload' && (
              <Button kind="default" icon="edit" onClick={() => setEditing(true)}>
                Edit details
              </Button>
            )}
            {(analysed || hasReview(game)) && (
              <Button kind="default" icon="target" href={`/learn?game=${encodeURIComponent(game.id)}`}>
                Practise this game
              </Button>
            )}
            {game.url && (
              <Button kind="default" icon="external" href={game.url} external>
                On {SOURCE_LABEL[game.source]}
              </Button>
            )}
            {neighbours.nextUnreviewed && (
              <Button kind="quiet" href={`/games/${neighbours.nextUnreviewed.id}${trail}`}>
                Next to review
              </Button>
            )}
            {walk(neighbours.previous, 'back', 'Newer game')}
            {walk(neighbours.next, 'forward', 'Older game')}
          </>
        }
      />

      {game.source === 'upload' && (
        <Modal open={editing} onClose={() => setEditing(false)} title="Edit details" width="38rem">
          {editing && (
            <UploadDetails
              userId={userId}
              game={game}
              games={games}
              onClose={() => setEditing(false)}
              onSaved={patch =>
                // the page's own copy, so what is shown follows without a round trip
                setGames(current =>
                  (current ?? []).map(entry => {
                    if (entry.id !== gameId) return entry
                    const { round, ratingChange, ratingList, ...rest } = patch
                    const next: GameRecord = { ...entry, ...rest }
                    if (round === null) delete next.round
                    else next.round = round
                    if (ratingChange === null) delete next.ratingChange
                    else next.ratingChange = ratingChange
                    if (ratingList === null) delete next.ratingList
                    else next.ratingList = ratingList
                    return next
                  }),
                )
              }
            />
          )}
        </Modal>
      )}

      <div className="grid gap-4 nav:gap-6 grid-cols-1 nav:grid-cols-2 items-start">
        {/* a board is square, so on a short window its width is capped by the height left */}
        <div className="min-w-0 w-full nav:max-w-[max(20rem,calc(100dvh-13rem))] flex flex-col gap-2">
          {player(orientation === 'white' ? 'black' : 'white')}
          <AnalysedBoard
            fen={fen}
            orientation={orientation}
            highlight={standing ? [standing.from, standing.to] : []}
            // `cursor` is -1 off the game, where a move was never analysed
            badge={
              standing && cursor >= 0 && engineTags.has(cursor)
                ? { square: standing.to, mark: engineTags.get(cursor)! }
                : null
            }
            // `playAt` follows a move already in the tree, so only a new move makes a branch
            onPlay={move => {
              const played = playAt(moveTree, path, move)
              if (!played) return
              setMoved(played.path, played.tree)
              if (played.added) setEdited({ gameId: game.id, tree: played.tree })
            }}
          />
          {player(orientation)}
        </div>

        <div className="flex flex-col gap-4 min-w-0">
          <Panel flush>
            {/* first on a phone, where it sits right under the board */}
            <div className="flex flex-col">
              <EvalGraph game={game} ply={cursor} onPickPly={ply => setMoved(mainPath(moveTree, ply + 1))} />
              <MoveList
                plies={replay.plies}
                current={cursor}
                onBranch={!onLine}
                onPick={index => setMoved(mainPath(moveTree, index + 1))}
                onOpen={setAsked}
                onOpenLine={at => setAskedLine(branchLine(moveTree, at, replay.plies.length))}
                tags={engineTags}
                reviewed={reviewed}
                secondsByPly={spentByPly}
                thinks={thinks}
                yourColor={game.color}
                tree={moveTree}
                path={path}
                onPath={setMoved}
                styleOf={styleOf}
              />
              {replay.truncated && (
                <p className="px-4 py-2 text-sm text-mistake border-t border-line">
                  The stored moves stopped making sense part of the way through.
                </p>
              )}
              {(addedMove || unsavedLines) && (
                <div className="flex items-center gap-2 px-4 py-2 border-t border-line">
                  {!onLine && (
                    <Button
                      kind="quiet"
                      size="sm"
                      onClick={() => setMoved(mainPath(moveTree, path.length))}
                      title="Put the board back on the game at this point"
                    >
                      Back to the game
                    </Button>
                  )}
                  {addedMove && (
                    <Button
                      kind="quiet"
                      size="sm"
                      icon="trash"
                      // only what is saved asks first: a move just tried out goes on the press
                      onClick={() =>
                        pathOfLine(derived, boardLine) ? setRemoving(boardLine) : dropMove(boardLine)
                      }
                      title="Remove this move and everything after it"
                    >
                      Remove this move
                    </Button>
                  )}
                  {unsavedLines && (
                    <Button
                      kind="default"
                      size="sm"
                      className="ml-auto"
                      busy={savingLines}
                      onClick={saveLines}
                      title="Keep the lines you have played out on this game"
                    >
                      Save lines
                    </Button>
                  )}
                </div>
              )}
              <div className="flex items-center gap-1.5 px-4 nav:px-5 py-3.5 border-t border-line max-nav:order-first max-nav:border-t-0 max-nav:border-b max-nav:px-3 max-nav:py-2">
                <Button
                  kind="default"
                  icon="start"
                  className={stepper}
                  onClick={() => setMoved([])}
                  disabled={path.length === 0}
                  aria-label="First move"
                  title="First move"
                />
                <Button
                  kind="default"
                  icon="back"
                  className={stepper}
                  onClick={() => step(-1)}
                  disabled={path.length === 0}
                  aria-label="Previous move"
                  title="Previous move"
                />
                <Button
                  kind="default"
                  icon="forward"
                  className={stepper}
                  onClick={() => step(1)}
                  disabled={!forward}
                  aria-label="Next move"
                  title="Next move"
                />
                <Button
                  kind="default"
                  icon="end"
                  className={stepper}
                  onClick={() => setMoved(mainPath(moveTree, replay.plies.length))}
                  disabled={onLine && cursor >= replay.plies.length - 1}
                  aria-label="Last move"
                  title="Last move"
                />
                <Button
                  kind="default"
                  icon="flip"
                  className={stepper}
                  onClick={() => setFlipped(value => !value)}
                  aria-label="Flip the board"
                  title="Flip the board"
                />
                <AnalysisSettingsButton />
              </div>
            </div>
          </Panel>

          {reading && (
            <RepertoirePanel
              game={game}
              book={repertoire![game.color]}
              reading={reading}
              onShow={() => setMoved(mainPath(moveTree, reading.ply))}
            />
          )}

          <CurrentMovePanel
            userId={userId}
            game={game}
            ply={cursor}
            line={!onLine && standing ? standing.san : null}
            seconds={spentByPly.get(cursor)}
            onDone={applyAnalysed}
            onTry={san => {
              const before = mainPath(moveTree, cursor)
              const grown = addLine(moveTree, before, [san])
              setMoved(grown.path, grown.tree)
              setEdited({ gameId: game.id, tree: grown.tree })
            }}
            onWrite={() => setAsked(cursor)}
            playFromHere={
              <>
                <PlayFromHere
                  practice={game.practice}
                  color={game.color}
                  opponentRating={game.opponentRating}
                  line={boardLine}
                  cp={standingCp}
                  onPlayed={played => {
                    setGames(current => withTry(current ?? [], game.id, played))
                    return savePracticeGame(userId, game.id, played)
                  }}
                />
                <AddToDrills
                  userId={userId}
                  line={drillLine}
                  color={game.color}
                  name={`Against ${game.opponent}, move ${Math.floor(drillLine.length / 2) + 1}`}
                  origin={{ kind: 'game', id: game.id, ...(onLine && { at: drillLine.length }) }}
                  tagNames={trainableMistakes(game.review)
                    .filter(mistake => onLine && mistake.ply === drillLine.length)
                    .flatMap(mistake => mistake.tags.map(id => tagName(id, vocabulary)))}
                />
              </>
            }
          />
        </div>
      </div>

      <ReviewEditor
        userId={userId}
        game={game}
        plies={replay.plies}
        tagGroups={vocabulary}
        patternTags={patternTagList}
        onShowPly={ply => setMoved(mainPath(moveTree, ply + 1))}
        onSaved={applyReview}
        asked={asked}
        onAsked={setAsked}
        askedLine={askedLine}
        onAskedLine={setAskedLine}
        removing={removing}
        onRemoving={removed => {
          setRemoving(null)
          if (removed) dropMove(removed)
        }}
      />
    </>
  )
}

export default function GamePage() {
  const params = useParams<{ id: string }>()

  return (
    <PageShell title="Game" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          {/* keyed so moving to the next game resets the board and the review form */}
          <GameBody key={params.id} userId={user.uid} gameId={params.id} />
        </Suspense>
      )}
    </PageShell>
  )
}
