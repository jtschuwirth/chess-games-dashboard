'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useAnalysisQueue } from '@/components/AnalyseButton'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import FilterBar from '@/components/FilterBar'
import DrillDialog, { type DrillOffer } from '@/components/DrillDialog'
import MistakeEditDialog from '@/components/MistakeEditDialog'
import MistakeHeatmap from '@/components/MistakeHeatmap'
import MoveFilterRows, { moveFilterPills } from '@/components/MoveFilterRows'
import PageShell, { LoadError } from '@/components/PageShell'
import PieceSprites, { PieceIcon } from '@/components/PieceSprites'
import QueueNotice from '@/components/QueueNotice'
import ReviewPanel from '@/components/ReviewPanel'
import SavedFilters from '@/components/SavedFilters'
import Panel from '@/components/Section'
import { Meter, Stat, StatRow } from '@/components/ui/Figures'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import Tabs from '@/components/ui/Tabs'
import { enqueue } from '@/lib/analysis-queue'
import { formatDuration } from '@/lib/clocks'
import { readFilters } from '@/lib/dashboard-filters'
import { formatDate } from '@/lib/days'
import { getDrills, getPatterns, getTagGroups } from '@/lib/firestore'
import {
  NO_MISTAKE_FILTER,
  PIECES,
  PIECE_LABEL,
  activeMarks,
  activeMoveRows,
  countBy,
  except,
  exceptSquares,
  matchesMistake,
  mistakeRows,
  readMoveFilter,
  toggleIn,
  writeMoveFilter,
  type MistakeFilter,
  type MistakeRow,
} from '@/lib/mistakes'
import { START_FEN } from '@/lib/movetree'
import { withFrom } from '@/lib/nav'
import { patternTags } from '@/lib/pattern'
import { positionAfter } from '@/lib/practice'
import { formatEval, markColor } from '@/lib/review'
import { tagName, type TagGroup } from '@/lib/tags'
import { useSlice } from '@/lib/use-slice'
import {
  BREADTHS,
  BREADTH_HINT,
  BREADTH_LABEL,
  STANDINGS,
  STANDING_LABEL,
  VERDICT_LABEL,
  breadthOf,
  imbalanceAt,
  materialLabel,
  pendingPlies,
  standingOf,
  verdictHint,
  verdictRecipe,
  verdictTally,
} from '@/lib/verdict'
import type { DrillPosition, GameRecord, PatternRecord, VerdictKind } from '@/types/chess'

const FIRST = 25
const PAGE = 50
const TOP_KINDS = 7

const MARK_NAME: Record<string, string> = { '??': 'Blunders', '?': 'Mistakes', '?!': 'Inaccuracies' }

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** Named amounts as bars, and each one the filter for itself. */
function Bars({
  title,
  rows,
  picked,
  onPick,
}: {
  title: string
  rows: { value: string; label: string; count: number; title?: string }[]
  picked: string[]
  onPick: (value: string) => void
}) {
  const most = Math.max(1, ...rows.map(row => row.count))
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold text-ink mb-1">{title}</h3>
      {rows.map(row => {
        const on = picked.includes(row.value)
        return (
          <button
            key={row.value}
            type="button"
            aria-pressed={on}
            disabled={row.count === 0 && !on}
            onClick={() => onPick(row.value)}
            title={row.title}
            className={`flex items-center gap-3 -mx-2 px-2 py-1 rounded-tag text-sm text-left transition-colors enabled:hover:bg-raised disabled:opacity-45 disabled:cursor-default ${
              on ? 'bg-fill-you text-you' : ''
            }`}
          >
            <span className="w-16 shrink-0">{row.label}</span>
            <Meter share={row.count / most} tone={on ? 'you' : 'neutral'} />
            <span className="w-7 shrink-0 text-right font-medium text-ink">{row.count}</span>
          </button>
        )
      })}
    </div>
  )
}

function Kinds({ rows }: { rows: MistakeRow[] }) {
  const [all, setAll] = useState(false)
  const kinds = useMemo(() => {
    const read = rows.flatMap(row => (row.verdict ? [row.verdict.verdict] : []))
    return [...countBy(read, kind => kind)].sort((a, b) => b[1] - a[1]) as [VerdictKind, number][]
  }, [rows])
  if (kinds.length === 0) return <p className="text-sm text-ink-3">None of these moves have been read yet.</p>
  return (
    <div className="flex flex-col gap-3">
      {(all ? kinds : kinds.slice(0, TOP_KINDS)).map(([kind, count]) => (
        <div key={kind} title={verdictRecipe(kind)} className="flex flex-col gap-[5px]">
          <div className="flex justify-between text-sm text-ink">
            {sentence(VERDICT_LABEL[kind])}
            <span className="font-medium">{count}</span>
          </div>
          <Meter share={count / kinds[0][1]} tone="mistake" />
        </div>
      ))}
      {kinds.length > TOP_KINDS && (
        <Button kind="quiet" onClick={() => setAll(current => !current)} className="self-start -ml-3.5">
          {all ? 'Show fewer kinds' : `Show ${kinds.length - TOP_KINDS} more kinds`}
        </Button>
      )}
    </div>
  )
}

function Row({
  row,
  href,
  drilled,
  onDrill,
  onEdit,
}: {
  row: MistakeRow
  href: string
  /** The position before this move is in your drills already. */
  drilled: boolean
  onDrill: () => void
  onEdit: () => void
}) {
  const { verdict, game } = row
  const breadth = verdict && breadthOf(verdict.holds, verdict.looked)
  const imbalance = verdict && imbalanceAt(verdict)
  const kind = verdict && sentence(VERDICT_LABEL[verdict.verdict])
  return (
    <tr>
      <th scope="row">
        <Link href={href} className="flex items-center gap-3 font-semibold hover:underline">
          <span className="bg-board-dark rounded-tag shrink-0">
            <PieceIcon piece={row.piece} color={game.color} size="w-[26px] h-[26px]" />
          </span>
          <span className="whitespace-nowrap">
            {row.moveNumber}
            {game.color === 'white' ? '.' : '...'}
            {row.san}
            <span className={markColor(row.tag)}>{row.tag}</span>
          </span>
        </Link>
        <span className="nav:hidden block mt-1 text-xs font-normal text-ink-3">
          {[kind, game.opponent].filter(Boolean).join(', ')}
        </span>
      </th>
      <td className="whitespace-nowrap">
        {formatEval(row.cpBefore, game.color)} <span className="text-ink-3">to</span>{' '}
        <span className="font-medium text-ink">{formatEval(row.cpAfter, game.color)}</span>
      </td>
      <td
        className="hide-m"
        title={
          breadth
            ? [verdictHint(standingOf(row.cpBefore), standingOf(row.cpAfter), breadth), imbalance && materialLabel(imbalance)]
                .filter(Boolean)
                .join('. ')
            : undefined
        }
      >
        {kind ?? <span className="text-ink-3">Not read</span>}
      </td>
      <td className="hide-m">{sentence(STANDING_LABEL[row.stood])}</td>
      <td className="hide-m" title={verdict ? `${verdict.holds} of ${verdict.looked} moves were good` : undefined}>
        {breadth && sentence(BREADTH_LABEL[breadth])}
      </td>
      <td className="r hide-m whitespace-nowrap">{row.think !== null && formatDuration(row.think)}</td>
      <td className="hide-m" title={formatDate(game.playedAt)}>
        {game.opponent}
      </td>
      <td className="r">
        <span className="inline-flex items-center gap-1">
          {/* the drill over this row's game, with nothing dealt yet */}
          <span className="max-nav:hidden">
            <Button
              kind="quiet"
              icon="target"
              href={`/learn?game=${encodeURIComponent(game.id)}`}
              title="Practise this game"
              aria-label={`Practise the game against ${game.opponent}`}
            />
          </span>
          <Button
            kind="quiet"
            icon={drilled ? 'check' : 'plus'}
            className={drilled ? 'text-win' : ''}
            onClick={onDrill}
            title={drilled ? 'In your drills' : 'Add to drills'}
            aria-label={drilled ? `${row.san} is in your drills` : `Add ${row.san} to drills`}
          />
          <Button kind="default" onClick={onEdit} aria-label={`Write up ${row.san}`}>
            {row.reviewed ? 'Edit write-up' : 'Write up'}
          </Button>
        </span>
      </td>
    </tr>
  )
}

function MistakesBody({ userId }: { userId: string }) {
  const params = useSearchParams()
  const [filter, setFilter] = useState<MistakeFilter>(() => readMoveFilter(new URLSearchParams(params.toString())))
  const [view, setView] = useState<'moves' | 'tags'>(params.get('view') === 'tags' ? 'tags' : 'moves')
  const slice = useSlice(userId, { ...writeMoveFilter(filter), ...(view === 'tags' ? { view } : {}) })
  const { games, setGames, scoped, error, reload, bar, search, crumb, filters, patch } = slice
  const [patterns, setPatterns] = useState<PatternRecord[]>([])
  /** The tag vocabulary, which the write-up form offers. */
  const [vocabulary, setVocabulary] = useState<TagGroup[]>([])
  const [editing, setEditing] = useState<MistakeRow | null>(null)
  const [limit, setLimit] = useState(FIRST)
  /** The mistake being put in the drills, and the ones that are there. */
  const [offer, setOffer] = useState<DrillOffer | null>(null)
  const [drilled, setDrilled] = useState<DrillPosition[]>([])

  useEffect(() => {
    // the page reads without these; a write-up without them still saves
    Promise.all([getPatterns(userId, { fresh: false }), getTagGroups(userId)])
      .then(([loadedPatterns, loadedTags]) => {
        setPatterns(loadedPatterns)
        setVocabulary(loadedTags)
      })
      .catch(() => {})
    getDrills(userId, { onFresh: setDrilled })
      .then(setDrilled)
      .catch(() => {})
  }, [userId])
  const drilledMoves = useMemo(
    () => new Set(drilled.flatMap(({ origin }) => (origin.kind === 'game' ? [`${origin.id}:${origin.at}`] : []))),
    [drilled],
  )

  function drill({ game, ply, moveNumber, tags }: MistakeRow) {
    const { fen, before } = positionAfter(START_FEN, game.moves.slice(0, ply))
    setOffer({
      fen,
      before,
      color: game.color,
      name: `Against ${game.opponent}, move ${moveNumber}`,
      origin: { kind: 'game', id: game.id, at: ply },
      tagNames: tags.map(id => tagName(id, vocabulary)),
    })
  }

  /** Games analysed before the second pass came with the first, or stopped half way. */
  const unread = useMemo(() => verdictTally(scoped).pending, [scoped])
  const toRead = useMemo(() => unread.reduce((count, game) => count + pendingPlies(game).length, 0), [unread])
  const busy = useAnalysisQueue().active !== null

  const all = useMemo(() => mistakeRows(scoped), [scoped])
  const rows = useMemo(() => all.filter(row => matchesMistake(row, filter)), [all, filter])
  // the board sets the square filter, so it is drawn with that one left off
  const heatRows = useMemo(() => all.filter(row => matchesMistake(row, exceptSquares(filter))), [all, filter])
  // each row of bars counted with the others in force and not its own, so all of it stays pressable
  const bars = useMemo(() => {
    const by = (row: keyof MistakeFilter, of: (entry: MistakeRow) => string) =>
      countBy(all.filter(entry => matchesMistake(entry, except(filter, row))), of)
    return {
      stood: by('stood', row => row.stood),
      pieces: by('pieces', row => row.piece),
      breadth: by('breadth', row => row.breadth ?? ''),
      marks: by('marks', row => row.tag),
    }
  }, [all, filter])
  const patternTagList = useMemo(() => patternTags(patterns), [patterns])
  /* the row being edited, over the game as it stands now, so a save shows straight away */
  const editingRow = useMemo(() => {
    if (!editing) return null
    const game = (games ?? []).find(entry => entry.id === editing.game.id) ?? editing.game
    return { ...editing, game }
  }, [editing, games])

  const marks = activeMarks()
  const marked = marks.reduce((sum, mark) => sum + (bars.marks.get(mark) ?? 0), 0)
  // the deal also holds moves you starred or wrote up without a mark, so the marks go along
  const practice = new URLSearchParams({
    ...Object.fromEntries(new URLSearchParams(search)),
    ...writeMoveFilter({ ...filter, marks: filter.marks.length > 0 ? filter.marks : marks }),
    start: '1',
  })
  const pick = <K extends 'stood' | 'pieces' | 'breadth'>(row: K) => (value: string) =>
    setFilter(current => ({ ...current, [row]: toggleIn(current[row] as string[], value) }))
  const count = (tag: string) => rows.filter(row => row.tag === tag).length

  return (
    <>
      <PageHeader
        title="Mistakes"
        crumb={crumb}
        actions={
          rows.length > 0 && (
            <Button icon="target" href={withFrom(`/learn?${practice}`, '/mistakes')}>
              Practise all {rows.length}
            </Button>
          )
        }
      />
      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : games === null ? (
        <Skeleton rows={8} />
      ) : (
        <>
          <SavedFilters
            userId={userId}
            gamesOnly
            current={slice.query}
            onApply={query => {
              const params = new URLSearchParams(query ?? '')
              bar.setFilters(readFilters(params))
              setFilter(readMoveFilter(params))
            }}
          />
          <FilterBar
            {...bar}
            moves={{
              rows: <MoveFilterRows facts={all} filter={filter} onChange={setFilter} noun="mistake" />,
              active: activeMoveRows(filter),
              pills: moveFilterPills(filter, setFilter),
              onReset: () => setFilter(NO_MISTAKE_FILTER),
              count: `Show ${rows.length} ${rows.length === 1 ? 'mistake' : 'mistakes'}`,
            }}
          />
          <Tabs
            label="Mistakes"
            tabs={[
              { value: 'moves', label: 'By move' },
              { value: 'tags', label: 'By tag' },
            ]}
            value={view}
            onChange={setView}
          />

          {view === 'tags' ? (
            <ReviewPanel
              patternTags={patternTagList}
              games={scoped}
              activeTag={filters.tag}
              onPickTag={tag => patch({ tag })}
              hrefFor={game => withFrom(`/games/${game.id}${search}`, '/mistakes')}
            />
          ) : all.length === 0 ? (
            <Panel>
              <EmptyState
                title="Nothing marked here"
                action={
                  <Button kind="default" href={withFrom(`/games${search}`, '/mistakes')}>
                    Choose games to analyse
                  </Button>
                }
              >
                The engine has marked no moves in these games. Analyse some, or widen the filters.
              </EmptyState>
            </Panel>
          ) : (
            <>
              <StatRow>
                <Stat
                  value={rows.length}
                  label={`marked moves in ${scoped.length} ${scoped.length === 1 ? 'game' : 'games'}`}
                />
                {marks.map(mark => (
                  <Stat
                    key={mark}
                    value={
                      <>
                        {count(mark)} <span className={markColor(mark)}>{mark}</span>
                      </>
                    }
                    label={MARK_NAME[mark].toLowerCase()}
                  />
                ))}
                <Stat value={rows.filter(row => row.stood === 'winning').length} label="played from a winning position" />
              </StatRow>

              <QueueNotice />
              {!busy && unread.length > 0 && (
                <Notice
                  action={
                    <Button
                      kind="default"
                      size="sm"
                      onClick={() => {
                        for (const game of unread) enqueue(userId, game)
                      }}
                    >
                      Finish analysing
                    </Button>
                  }
                >
                  {toRead} marked {toRead === 1 ? 'move has' : 'moves have'} no kind yet, in {unread.length}{' '}
                  {unread.length === 1 ? 'game' : 'games'}. That takes about {Math.max(1, Math.round((toRead * 6) / 60))} min.
                </Notice>
              )}

              <div className="grid gap-4 nav:grid-cols-[380px_minmax(0,1fr)]">
                <MistakeHeatmap
                  rows={heatRows}
                  selected={filter.squares}
                  onToggle={square =>
                    setFilter(current => ({ ...current, squares: toggleIn(current.squares, square) }))
                  }
                  onClear={() => setFilter(current => ({ ...current, squares: [] }))}
                />
                <Panel title="What kind they were">
                  <div className="grid gap-7 md:grid-cols-2">
                    <Kinds rows={rows} />
                    <div className="flex flex-col gap-5">
                      <Bars
                        title="Where you stood before the move"
                        picked={filter.stood}
                        onPick={pick('stood')}
                        rows={[...STANDINGS]
                          .reverse()
                          .filter(standing => bars.stood.has(standing) || filter.stood.includes(standing))
                          .map(standing => ({
                            value: standing,
                            label: sentence(STANDING_LABEL[standing]),
                            count: bars.stood.get(standing) ?? 0,
                          }))}
                      />
                      <Bars
                        title="Piece you moved"
                        picked={filter.pieces}
                        onPick={pick('pieces')}
                        rows={PIECES.map(piece => ({
                          value: piece,
                          label: PIECE_LABEL[piece],
                          count: bars.pieces.get(piece) ?? 0,
                        })).sort((a, b) => b.count - a.count)}
                      />
                      <Bars
                        title="What the position asked for"
                        picked={filter.breadth}
                        onPick={pick('breadth')}
                        rows={BREADTHS.map(breadth => ({
                          value: breadth,
                          label: sentence(BREADTH_LABEL[breadth]),
                          count: bars.breadth.get(breadth) ?? 0,
                          title: BREADTH_HINT[breadth],
                        }))}
                      />
                    </div>
                  </div>
                </Panel>
              </div>

              <Panel
                flush
                title="Every mistake"
                actions={
                  <>
                    <Chip
                      active={filter.marks.length === 0}
                      count={marked}
                      onClick={() => setFilter(current => ({ ...current, marks: [] }))}
                    >
                      All
                    </Chip>
                    {marks.map(mark => (
                      <Chip
                        key={mark}
                        active={filter.marks.includes(mark)}
                        count={bars.marks.get(mark) ?? 0}
                        onClick={() => setFilter(current => ({ ...current, marks: [mark] }))}
                      >
                        {MARK_NAME[mark]}
                      </Chip>
                    ))}
                  </>
                }
              >
                {rows.length === 0 ? (
                  <EmptyState title="No mistakes match">Widen the filters to see more.</EmptyState>
                ) : (
                  <>
                    {/* the symbols every row's piece points at; draws nothing itself */}
                    <PieceSprites />
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th className="nav:w-[15%]">Move</th>
                          <th className="nav:w-[14%]">Evaluation</th>
                          <th className="hide-m w-[18%]">Kind</th>
                          <th className="hide-m w-[9%]">You were</th>
                          <th className="hide-m w-[9%]">Position</th>
                          <th className="r hide-m w-[8%]">Time</th>
                          <th className="hide-m w-[12%]">Opponent</th>
                          <th>
                            <span className="sr-only">Actions</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.slice(0, limit).map(row => (
                          <Row
                            key={`${row.game.id}:${row.ply}`}
                            row={row}
                            href={withFrom(`/games/${row.game.id}${search}`, '/mistakes')}
                            drilled={drilledMoves.has(`${row.game.id}:${row.ply}`)}
                            onDrill={() => drill(row)}
                            onEdit={() => setEditing(row)}
                          />
                        ))}
                      </tbody>
                    </table>
                    {rows.length > limit && (
                      <div className="flex items-center justify-between px-4 nav:px-5 py-4 border-t border-line">
                        <span className="text-sm text-ink-3">
                          Showing {limit} of {rows.length}
                        </span>
                        <Button kind="default" onClick={() => setLimit(current => current + PAGE)}>
                          Show {Math.min(PAGE, rows.length - limit)} more
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </Panel>
            </>
          )}
        </>
      )}
      <DrillDialog
        userId={userId}
        offer={offer}
        onClose={() => setOffer(null)}
        onChanged={(id, drill) => setDrilled(now => [...now.filter(one => one.id !== id), ...(drill ? [drill] : [])])}
      />
      <MistakeEditDialog
        userId={userId}
        row={editingRow}
        tagGroups={vocabulary}
        patternTags={patternTagList}
        onClose={() => setEditing(null)}
        onReviewed={(gameId, review) =>
          setGames(previous =>
            (previous ?? []).map(game =>
              game.id === gameId ? ({ ...game, review: review ?? undefined } as GameRecord) : game,
            ),
          )
        }
      />
    </>
  )
}

export default function MistakesPage() {
  return (
    <PageShell title="Mistakes" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <MistakesBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
