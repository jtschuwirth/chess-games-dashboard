'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Board from '@/components/Board'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import ConfirmDelete from '@/components/ConfirmDelete'
import PageShell, { errorText } from '@/components/PageShell'
import Panel, { usePhone } from '@/components/Section'
import { ResultBar } from '@/components/ui/Figures'
import Icon from '@/components/ui/Icon'
import Library, { List } from '@/components/ui/Library'
import Segmented from '@/components/ui/Segmented'
import Tag from '@/components/ui/Tag'
import { replayGame } from '@/lib/board'
import { computeStats, type StatBlock } from '@/lib/stats'
import OpeningForm from '@/components/OpeningForm'
import OpeningsTabs from '@/components/OpeningsTabs'
import TagPills from '@/components/TagPills'
import { useVocabulary } from '@/lib/use-vocabulary'
import {
  deleteOpening,
  getGames,
  getOpenings,
  getStudies,
  saveOpening,
  updateOpening,
} from '@/lib/firestore'
import {
  buildOpeningTree,
  formatMoves,
  gameMatchesNode,
  normalizeOpening,
  searchLines,
  type OpeningNode,
} from '@/lib/opening'
import { positionKeyMap } from '@/lib/scope'
import { studyOpeningIds } from '@/lib/studies'
import {
  type GameRecord,
  type NewOpeningLine,
  type OpeningColor,
  type OpeningLine,
  type StudyRecord,
} from '@/types/chess'

/** What the list is showing, kept for the visit so Back from a line finds it as it was. */
interface View {
  text: string
  color: OpeningColor
  /** The lines whose sub-variations are unfolded. */
  open: string[]
}

const NOTHING: View = { text: '', color: 'any', open: [] }
const VIEW_KEY = 'openings-view'

function readView(): View {
  try {
    return { ...NOTHING, ...JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? '{}') }
  } catch {
    return NOTHING
  }
}

function OpeningsBody({ userId }: { userId: string }) {
  const openingTags = useVocabulary(userId, 'openings')
  const [openings, setOpenings] = useState<OpeningLine[] | null>(null)
  const [games, setGames] = useState<GameRecord[]>([])
  const [studies, setStudies] = useState<StudyRecord[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  /** The line on the board beside the list. */
  const [pickedId, setPickedId] = useState<string | null>(null)
  // only ever mounted signed in, so never on the server
  const [view, setView] = useState<View>(readView)
  /** Lines folded or unfolded by hand against what the search opened. */
  const [flipped, setFlipped] = useState<string[]>([])

  useEffect(() => {
    try {
      sessionStorage.setItem(VIEW_KEY, JSON.stringify(view))
    } catch {
      // storage off: the list just opens folded next time
    }
  }, [view])

  /**
   * The lines first, the games after.
   *
   * They used to arrive together in one `Promise.all`, which meant the list waited on
   * a thousand game documents to show sixty-five saved lines — and then blocked paint
   * again replaying every one of them. The counts are a figure you glance at; the
   * tree is the page. So the tree renders as soon as it can and the counts appear
   * when they are ready.
   */
  const load = useCallback(() => {
    const lines = getOpenings(userId).then(loaded => {
      setOpenings(loaded)
      setError(null)
    })

    getGames(userId)
      .then(setGames)
      // a failed game read costs the counts, not the page
      .catch(() => setGames([]))

    // which lines have been written up, from the other end: a study names its openings
    getStudies(userId)
      .then(setStudies)
      .catch(() => setStudies([]))

    return lines.catch(caught =>
      setError(errorText(caught, 'Could not load your saved openings.')),
    )
  }, [userId])

  useEffect(() => {
    load()
  }, [load])

  const tree = useMemo(() => buildOpeningTree(openings ?? []), [openings])
  const narrowed = view.text.trim() !== '' || view.color !== 'any'
  const found = useMemo(() => searchLines(tree, view.text, view.color), [tree, view.text, view.color])

  const isOpen = (id: string) =>
    narrowed ? found.leads.has(id) !== flipped.includes(id) : view.open.includes(id)

  function toggle(id: string) {
    const flip = (ids: string[]) => (ids.includes(id) ? ids.filter(entry => entry !== id) : [...ids, id])
    if (narrowed) setFlipped(flip)
    else setView(current => ({ ...current, open: flip(current.open) }))
  }

  function search(changes: Partial<View>) {
    setView(current => ({ ...current, ...changes }))
    setFlipped([])
  }

  /** The unfolded lines; under a line the search found, everything stays reachable. */
  const rows: { node: OpeningNode; parent: OpeningNode | null }[] = []
  const list = (nodes: OpeningNode[], parent: OpeningNode | null, inside: boolean) => {
    for (const node of nodes) {
      const { id } = node.opening
      const hit = inside || found.matches.has(id)
      if (!hit && !found.leads.has(id)) continue
      rows.push({ node, parent })
      if (isOpen(id)) list(node.children, node, hit)
    }
  }
  list(tree, null, false)

  /**
   * How each line has gone, by the dashboard's own rule, so the two can never disagree.
   *
   * Rewriting the matching to walk each game once was measured on the real data: the same
   * counts and 20% slower. So the simple version stays, and the lines do not wait for it.
   */
  const results = useMemo(() => {
    const keys = positionKeyMap(games)
    const map = new Map<string, StatBlock>()
    const walk = (nodes: OpeningNode[]) => {
      for (const node of nodes) {
        map.set(
          node.opening.id,
          computeStats(games.filter(game => gameMatchesNode(game, keys.get(game.id) ?? new Map(), node))),
        )
        walk(node.children)
      }
    }
    walk(tree)
    return map
  }, [games, tree])

  /** How many studies cover each line, read from the other end of `openingIds`. */
  const studyCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const study of studies) {
      for (const id of studyOpeningIds(study)) map.set(id, (map.get(id) ?? 0) + 1)
    }
    return map
  }, [studies])

  const editing = openings?.find(opening => opening.id === editingId) ?? null

  async function handleSubmit(opening: NewOpeningLine) {
    setError(null)
    if (editingId) {
      await updateOpening(userId, editingId, opening)
      // through the reader, so the row on screen is the row a reload would draw — it is
      // where `keys` comes from, and a bare spread would leave the edited line matching
      // whatever it matched before
      setOpenings(prev =>
        (prev ?? []).map(item =>
          item.id === editingId ? normalizeOpening({ ...opening, id: editingId }) : item,
        ),
      )
      return
    }

    const id = await saveOpening(userId, opening)
    setOpenings(prev => [...(prev ?? []), normalizeOpening({ ...opening, id })])
  }

  async function handleDelete(openingId: string) {
    setError(null)
    try {
      await deleteOpening(userId, openingId)
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that opening.'))
      return
    }
    setOpenings(prev => (prev ?? []).filter(opening => opening.id !== openingId))
    if (editingId === openingId) setEditingId(null)
  }

  const picked = rows.find(row => row.node.opening.id === pickedId) ?? rows[0]
  const phone = usePhone()

  return (
    <Library
      title="Openings"
      sub={
        openings && openings.length > 0
          ? `${openings.length} line${openings.length === 1 ? '' : 's'} saved in ${tree.length} opening${tree.length === 1 ? '' : 's'}.`
          : 'The lines you play, and how each one is going.'
      }
      actions={
        <>
          <Button kind="default" href="/settings?tab=tags&kind=openings">
            Manage tags
          </Button>
          <Button icon="plus" onClick={() => setAdding(true)}>
            Add a line
          </Button>
        </>
      }
      search={{ value: view.text, onChange: text => search({ text }), placeholder: 'Name or moves, like Exchange or 2.d4 d5' }}
      filters={
        <Segmented
          label="Colour"
          value={view.color}
          onChange={color => search({ color })}
          options={[
            { value: 'any' as OpeningColor, label: 'Both' },
            { value: 'white' as OpeningColor, label: <><ColorDot color="white" size="w-2.5 h-2.5" />White</> },
            { value: 'black' as OpeningColor, label: <><ColorDot color="black" size="w-2.5 h-2.5" />Black</> },
          ]}
        />
      }
      error={error}
      onRetry={load}
      loading={openings === null}
      count={openings?.length ?? 0}
      shown={rows.length}
      onClear={() => search({ text: '', color: 'any' })}
      empty={{ title: 'No lines saved yet', text: 'Save a line you play and every game that reached it is counted under it.' }}
      before={
        <>
          <OpeningsTabs value="/openings" />
          {(editing || adding) && (
            <OpeningForm
              key={editingId ?? 'new'}
              initial={editing}
              others={(openings ?? []).filter(opening => opening.id !== editingId)}
              onSubmit={handleSubmit}
              vocabulary={openingTags}
              onClose={() => {
                setEditingId(null)
                setAdding(false)
              }}
            />
          )}
        </>
      }
    >
      <div className="grid nav:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-4 items-start">
        <List>
          {rows.map(({ node: { opening, depth, children }, parent }) => {
            const { id } = opening
            const count = results.get(id)?.total ?? 0
            const written = studyCounts.get(id) ?? 0
            const on = !phone && picked?.node.opening.id === id
            return (
              <div
                key={id}
                style={{ paddingLeft: 14 + depth * 22 }}
                className={`flex items-center gap-2.5 pr-5 max-nav:pr-4 py-3 transition-colors ${on ? 'bg-fill-you' : 'hover:bg-raised'}`}
              >
                {children.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => toggle(id)}
                    aria-expanded={isOpen(id)}
                    aria-label={`${isOpen(id) ? 'Close' : 'Open'} the lines under ${opening.name}`}
                    className="w-6 h-8 shrink-0 inline-flex items-center justify-center rounded-tag text-ink-3 hover:text-ink"
                  >
                    <Icon name={isOpen(id) ? 'down' : 'right'} size="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="w-6 shrink-0" />
                )}
                {opening.color !== parent?.opening.color && <ColorDot color={opening.color} size="w-2.5 h-2.5" />}
                {/* a press puts the line on the board beside the list; a second one opens it */}
                <Link
                  href={`/openings/${id}`}
                  aria-current={on || undefined}
                  onClick={event => {
                    if (phone || on || event.metaKey || event.ctrlKey || event.shiftKey) return
                    event.preventDefault()
                    setPickedId(id)
                  }}
                  className="min-w-0 flex-1"
                >
                  <span className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-ink">{opening.name}</span>
                    <TagPills tags={opening.tags ?? []} vocabulary={openingTags} />
                  </span>
                  {/* what it adds to the line above it, which is on screen right there */}
                  <span title={formatMoves(opening.moves)} className="block text-sm text-ink-3 break-words">
                    {formatMoves(opening.moves.slice(parent?.opening.ply ?? 0), parent?.opening.ply)}
                  </span>
                </Link>
                {written > 0 && (
                  <Tag tone="you">
                    {written} {written === 1 ? 'study' : 'studies'}
                  </Tag>
                )}
                {games.length > 0 && (
                  <span className={`text-sm whitespace-nowrap ${count === 0 ? 'text-ink-3' : ''}`}>
                    {count === 0 ? 'No games' : `${count} game${count === 1 ? '' : 's'}`}
                  </span>
                )}
              </div>
            )
          })}
        </List>

        {picked && !phone && (
          <Preview
            opening={picked.node.opening}
            stats={results.get(picked.node.opening.id)}
            onEdit={() => setEditingId(picked.node.opening.id)}
            onDelete={() => handleDelete(picked.node.opening.id)}
          />
        )}
      </div>
    </Library>
  )
}

/** The picked line on a board, how it has gone, and what you can do to it. */
function Preview({
  opening,
  stats,
  onEdit,
  onDelete,
}: {
  opening: OpeningLine
  stats?: StatBlock
  onEdit: () => void
  onDelete: () => void
}) {
  const last = useMemo(() => {
    const { fens, plies } = replayGame(opening.moves)
    const ply = plies[plies.length - 1]
    return { fen: fens[fens.length - 1], squares: ply ? [ply.from, ply.to] : [] }
  }, [opening.moves])
  return (
    <Panel className="sticky top-0">
      <Board fen={last.fen} orientation={opening.color === 'black' ? 'black' : 'white'} highlight={last.squares} />
      <div>
        <h2 className="text-md font-semibold text-ink">{opening.name}</h2>
        <p className="text-sm text-ink-3">{formatMoves(opening.moves)}</p>
      </div>
      {stats && stats.total > 0 && (
        <div className="flex flex-col gap-2 text-sm">
          <ResultBar wins={stats.wins} draws={stats.draws} losses={stats.losses} />
          <span className="flex justify-between gap-3">
            <span>
              {stats.wins} won, {stats.draws} drawn, {stats.losses} lost
            </span>
            <span className="font-semibold text-ink">{stats.score}%</span>
          </span>
        </div>
      )}
      <div className="flex items-center gap-2">
        <Button kind="default" href={`/openings/${opening.id}`}>
          Open
        </Button>
        <Button kind="quiet" icon="edit" onClick={onEdit}>
          Edit
        </Button>
        <ConfirmDelete
          label={null}
          title="Delete this line"
          ask={`Delete ${opening.name}?`}
          warning="The games stay. The lines saved under it move up to the line above."
          confirm="Delete line"
          onConfirm={onDelete}
          className="ml-auto"
        />
      </div>
    </Panel>
  )
}

export default function OpeningsPage() {
  return (
    <PageShell title="Openings" header={false}>
      {user => <OpeningsBody userId={user.uid} />}
    </PageShell>
  )
}
