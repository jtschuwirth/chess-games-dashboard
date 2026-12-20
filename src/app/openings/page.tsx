'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import Button from '@/components/Button'
import { FilterFrame, FilterGrid, FilterRow, Segmented } from '@/components/FilterPanel'
import OpeningForm from '@/components/OpeningForm'
import TagPills from '@/components/TagPills'
import { useVocabulary } from '@/lib/use-vocabulary'
import { INPUT } from '@/components/ui'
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
import {
  COLOR_LABEL,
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
   * How many games each line covers, so the list answers "where are my games" without
   * opening every study. The dashboard's own rule, so the two can never disagree.
   *
   * Rewriting the matching to walk each game once instead of asking each node about
   * each game was measured against this on the real data — identical counts, and 20%
   * *slower*. So the simple version stays, and the lines do not wait for the games.
   */
  const counts = useMemo(() => {
    const keys = positionKeyMap(games)
    const map = new Map<string, number>()

    const walk = (nodes: OpeningNode[]) => {
      for (const node of nodes) {
        map.set(
          node.opening.id,
          games.filter(game => gameMatchesNode(game, keys.get(game.id) ?? new Map(), node)).length,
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
      for (const id of study.openingIds) map.set(id, (map.get(id) ?? 0) + 1)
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
      setEditingId(null)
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

  return (
    <>
      <div className="flex items-center gap-3">
        {openings !== null && !editingId && !adding && openings.length > 0 && (
          <Button onClick={() => setAdding(true)}>+ Save an opening</Button>
        )}
        <Link
          href="/tags?tab=openings"
          className="ml-auto px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:border-zinc-600 transition-colors"
        >
          Tags
        </Link>
      </div>

      {(editingId || adding || openings?.length === 0) && (
        <OpeningForm
          key={editingId ?? 'new'}
          initial={editing}
          others={(openings ?? []).filter(opening => opening.id !== editingId)}
          onSubmit={handleSubmit}
          vocabulary={openingTags}
          onCancel={
            editingId ? () => setEditingId(null) : adding ? () => setAdding(false) : undefined
          }
        />
      )}

      {error && <LoadError message={error} onRetry={load} />}

      {openings === null ? (
        <div className="py-16 flex justify-center">
          <Spinner size="w-6 h-6" />
        </div>
      ) : openings.length === 0 ? (
        <div className="py-16 text-center text-zinc-500">
          No openings saved yet — add your first line above.
        </div>
      ) : (
        <>
          <FilterFrame
            id="openings-filters"
            title="Find"
            icon="search"
            subtitle={
              narrowed
                ? `${found.matches.size} of ${openings.length} lines`
                : `${openings.length} line${openings.length === 1 ? '' : 's'} in ${tree.length} opening${tree.length === 1 ? '' : 's'}`
            }
            onReset={narrowed ? () => search({ text: '', color: 'any' }) : undefined}
          >
            <FilterGrid>
              <FilterRow label="Name or moves">
                <input
                  value={view.text}
                  onChange={event => search({ text: event.target.value })}
                  aria-label="Name or moves"
                  placeholder="Exchange, or 2. d4 d5 3. exd5"
                  className={`${INPUT} w-full`}
                />
              </FilterRow>
              <FilterRow label="Colour">
                <Segmented
                  label="Colour"
                  value={view.color}
                  onChange={color => search({ color })}
                  options={(['any', 'white', 'black'] as OpeningColor[]).map(value => ({
                    value,
                    label: COLOR_LABEL[value],
                  }))}
                />
              </FilterRow>
            </FilterGrid>
          </FilterFrame>

          {rows.length === 0 && (
            <p className="py-12 text-center text-sm text-zinc-500">No saved line matches.</p>
          )}
          <div className="flex flex-col divide-y divide-zinc-800 border border-zinc-800 rounded-xl overflow-hidden empty:hidden">
            {rows.map(({ node: { opening, depth, children }, parent }) => (
              <div
                key={opening.id}
                style={{ paddingLeft: 8 + depth * 20 }}
                className={`flex items-start gap-2 pr-5 py-3 transition-colors group ${
                  opening.id === editingId ? 'bg-zinc-800' : 'bg-zinc-900 hover:bg-zinc-800'
                }`}
              >
                {children.length > 0 ? (
                  <button
                    onClick={() => toggle(opening.id)}
                    aria-expanded={isOpen(opening.id)}
                    aria-label={`Sub-variations of ${opening.name}`}
                    className="w-7 h-7 -my-1 shrink-0 flex items-center justify-center rounded text-zinc-500 hover:text-zinc-100 hover:bg-zinc-700 transition-colors"
                  >
                    {isOpen(opening.id) ? '−' : '+'}
                  </button>
                ) : (
                  <span className="w-7 shrink-0" />
                )}
                {/* the row is the way in to the study; Edit and delete stay outside the
                    link, because a button inside an anchor is both invalid and unusable */}
                <Link
                  href={`/openings/${opening.id}`}
                  className="flex-1 min-w-0"
                >
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="font-medium text-sm">{opening.name}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-400">
                      {COLOR_LABEL[opening.color]}
                    </span>
                    <TagPills tags={opening.tags ?? []} vocabulary={openingTags} />
                    <span className="text-xs text-zinc-600">
                      {/*
                        Other ways in are a count here rather than rows: they are the same
                        opening, so listing them would be the self-nesting they replaced.
                      */}
                      {opening.alts &&
                        opening.alts.length > 0 &&
                        `${opening.alts.length} other way${opening.alts.length === 1 ? '' : 's'} in`}
                      {children.length > 0 &&
                        `${opening.alts?.length ? ' · ' : ''}${children.length} sub-variation${children.length === 1 ? '' : 's'}`}
                    </span>
                    {(studyCounts.get(opening.id) ?? 0) > 0 && (
                      <span
                        title={`${studyCounts.get(opening.id)} stud${
                          studyCounts.get(opening.id) === 1 ? 'y covers' : 'ies cover'
                        } this line`}
                        className="text-xs px-1.5 py-0.5 rounded border border-sky-500/30 bg-sky-500/15 text-sky-300"
                      >
                        📚 {studyCounts.get(opening.id)}
                      </span>
                    )}
                    {(counts.get(opening.id) ?? 0) > 0 && (
                      <span className="text-xs text-zinc-600">
                        {counts.get(opening.id)} game{counts.get(opening.id) === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  {/* what it adds to the line above it, which is on screen right there */}
                  <div
                    title={formatMoves(opening.moves)}
                    className="text-xs text-zinc-500 font-mono mt-1 break-words"
                  >
                    {formatMoves(opening.moves.slice(parent?.opening.ply ?? 0), parent?.opening.ply)}
                  </div>
                </Link>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    onClick={() => setEditingId(opening.id)}
                    className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => handleDelete(opening.id)}
                    className="opacity-0 pointer-coarse:opacity-100 group-hover:opacity-100 text-zinc-600 hover:text-red-400 transition-all text-lg leading-none"
                    title="Delete opening"
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
}

export default function OpeningsPage() {
  return <PageShell title="Openings">{user => <OpeningsBody userId={user.uid} />}</PageShell>
}
