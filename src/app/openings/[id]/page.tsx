'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import ColorDot from '@/components/ColorDot'
import { useVocabulary } from '@/lib/use-vocabulary'
import { ensureTagsNamed } from '@/lib/tags'
import { orderedStudyTags, studyTagName } from '@/lib/study-tags'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import ConfirmDelete from '@/components/ConfirmDelete'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import OpeningForm from '@/components/OpeningForm'
import RepertoireLinks from '@/components/RepertoireLinks'
import TagPills from '@/components/TagPills'
import { Delta, ResultBar, Stat, StatRow } from '@/components/ui/Figures'
import Icon from '@/components/ui/Icon'
import { ListRow } from '@/components/ui/Library'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'
import {
  deleteOpening,
  getGames,
  getOpenings,
  getStudies,
  getVocabulary,
  saveOpening,
  saveStudyRecord,
  saveVocabulary,
  updateOpening,
} from '@/lib/firestore'
import { mainPath, treeFromMoves } from '@/lib/movetree'
import { eloTally, ratingChanges, ratingPool } from '@/lib/rating-change'
import { positionKeyMap } from '@/lib/scope'
import { averageDecidingMove } from '@/lib/shape'
import { computeStats } from '@/lib/stats'
import { useCrumb } from '@/lib/use-crumb'
import { withFrom } from '@/lib/nav'
import {
  buildOpeningTree,
  findPath,
  formatMoves,
  gameMatchesNode,
  openingLines,
  type OpeningNode,
} from '@/lib/opening'
import { emptyStudy, studyBody, studyHasContent } from '@/lib/study'
import { STUDY_KIND_LABEL, newStudy } from '@/lib/studies'
import { COLOR_LABEL, type GameRecord, type NewOpeningLine, type OpeningLine, type StudyRecord } from '@/types/chess'
import Button from '@/components/Button'

/**
 * One saved line: its moves, its other ways in, and the lines saved under it.
 *
 * It used to be the opening's write-up as well — the overview, the plans, the patterns,
 * the lichess studies and the references — and that is the Studies section's job now. The
 * reason is that a write-up is not about a move order: the Panov and the Queen's Gambit
 * both reach an isolated queen's pawn, and with the prose attached to a line there was
 * nowhere for the shared half to live but inside one of them, typed out again in the
 * other. So a study names the lines it covers, from the other end, and this page is what
 * it names.
 *
 * What is left is the line itself, which is what the repertoire is: where it sits, what
 * it plays, how else it is reached, and what is saved below it. Everything your games did
 * there is read in the study that covers it, or in the dashboard.
 */
function OpeningBody({ userId, openingId }: { userId: string; openingId: string }) {
  const openingTags = useVocabulary(userId, 'openings')
  const router = useRouter()
  const [openings, setOpenings] = useState<OpeningLine[] | null>(null)
  const [studies, setStudies] = useState<StudyRecord[]>([])
  const [missing, setMissing] = useState(false)
  const [games, setGames] = useState<GameRecord[]>([])
  /** The line being edited, or a new one being added under this. */
  const [form, setForm] = useState<'edit' | 'add' | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [flipped, setFlipped] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true

    /*
      Fresh, because a line you save on a laptop and open on a phone must not come from the
      phone's cache. That costs the lines that changed rather than all of them.
    */
    Promise.all([getOpenings(userId, { fresh: true }), getStudies(userId)])
      .then(([loadedOpenings, loadedStudies]) => {
        if (!live) return
        setOpenings(loadedOpenings)
        setStudies(loadedStudies)
        setMissing(!loadedOpenings.some(entry => entry.id === openingId))
        setLoadError(null)
      })
      .catch(caught => {
        if (!live) return
        setLoadError(errorText(caught, 'Could not load this opening.'))
      })

    // the line does not wait for the games, and a failed read of them costs the figures
    getGames(userId)
      .then(loaded => live && setGames(loaded))
      .catch(() => {})

    return () => {
      live = false
    }
  }, [userId, openingId, reload])

  const opening = openings?.find(entry => entry.id === openingId) ?? null
  const tree = useMemo(() => buildOpeningTree(openings ?? []), [openings])
  const path = useMemo(() => findPath(tree, openingId), [tree, openingId])
  const node = path[path.length - 1] ?? null

  /** The studies that name this line — the other end of a study's `openingIds`. */
  const studiesHere = useMemo(
    () => studies.filter(study => study.openingIds.includes(openingId)),
    [studies, openingId],
  )

  /**
   * Each way into this opening.
   *
   * The second, third and fourth Panov line goes here rather than into the tree — they
   * are the same opening, so a node each would be the self-nesting this replaced.
   */
  const waysIn = useMemo(() => (opening?.alts?.length ? openingLines(opening) : []), [opening])

  /** This line's own games and those of each line saved right under it. */
  const results = useMemo(() => {
    if (!node) return null
    const keys = positionKeyMap(games)
    const of = (at: OpeningNode) => games.filter(game => gameMatchesNode(game, keys.get(game.id) ?? new Map(), at))
    const here = of(node)
    return {
      stats: computeStats(here),
      // a rating only adds up inside one site and class, or one OTB list
      tally: ratingPool(here) ? eloTally(here, ratingChanges(games)) : null,
      decidedAt: averageDecidingMove(here),
      under: new Map(node.children.map(child => [child.opening.id, computeStats(of(child))])),
    }
  }, [games, node])

  const boardTree = useMemo(() => treeFromMoves(opening?.moves ?? []), [opening])

  async function save(line: NewOpeningLine) {
    if (form === 'edit') await updateOpening(userId, openingId, line)
    else await saveOpening(userId, line)
    setOpenings(await getOpenings(userId))
  }

  async function remove() {
    try {
      await deleteOpening(userId, openingId)
      router.push('/openings')
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that line.'))
    }
  }

  /**
   * Start a study from this line, carrying over anything already written on it.
   *
   * The prose written here before studies existed is not thrown away and is not editable
   * here either: this is the one press that moves it. The opening's own `study` field is
   * left exactly as it is — inert, like `ignored` before it — because deleting it would
   * make the move irreversible for the sake of tidiness.
   */
  async function startStudy() {
    if (!opening) return

    setBusy(true)
    setError(null)

    /*
      The study is filed under tags from the studies' own vocabulary, found by name and
      added to it where missing: that it is an opening, its colour, and the words the line
      itself is tagged with — never bare strings the vocabulary has never heard of.
    */
    let tags: string[]
    try {
      const vocabulary = await getVocabulary(userId, 'studies')
      const wanted = [
        'opening',
        ...(opening.color === 'any' ? [] : [opening.color]),
        ...(opening.tags ?? []).map(tag => studyTagName(tag, openingTags)),
      ]
      const ensured = ensureTagsNamed(vocabulary, wanted, 'Openings')
      if (ensured.groups !== vocabulary) await saveVocabulary(userId, 'studies', ensured.groups)
      tags = ensured.ids
    } catch (caught) {
      setError(errorText(caught, 'Could not read your study tags.'))
      setBusy(false)
      return
    }

    const body = newStudy({
      name: opening.name,
      description: '',
      tags,
      openingId,
      // stamped on the press rather than in a render, which the purity rule forbids
      createdAt: Date.now(),
    })
    const carried = opening.study ? studyBody(opening.study) : emptyStudy()

    /*
      A write-up carried over from the line was written against the fixed panels, so the
      study that receives it is one: those sentences sit in `body`, which the composed
      page has no section for, and starting a composed study here would hide them while
      claiming to have carried them. An opening with nothing written starts composed,
      which is every one of them from now on.
    */
    const format = studyHasContent(carried) ? ('fixed' as const) : body.format

    try {
      const id = await saveStudyRecord(userId, { ...body, body: carried, format })
      window.location.href = `/studies/${id}`
    } catch (caught) {
      setError(errorText(caught, 'Could not start that study.'))
      setBusy(false)
    }
  }

  const crumb = useCrumb({ href: '/openings', label: 'Openings' })

  if (loadError) return <LoadError message={loadError} onRetry={() => setReload(n => n + 1)} />
  if (missing) {
    return (
      <EmptyState title="This line is gone" action={<Button href="/openings">Back to openings</Button>}>
        It was deleted, or the link is wrong.
      </EmptyState>
    )
  }
  if (!opening) return <Skeleton rows={8} />

  const here = `/openings/${openingId}`
  const carriedOver = opening.study !== undefined && studyHasContent(opening.study)
  const facing = opening.color === 'black' ? 'black' : 'white'
  const at = mainPath(boardTree, cursor ?? opening.moves.length)

  return (
    <>
      <PageHeader
        title={opening.name}
        crumb={crumb}
        trail={path.slice(0, -1).map((ancestor, index) => (
          <span key={ancestor.opening.id} className="flex items-center gap-1.5">
            {index > 0 && <Icon name="right" size="w-3 h-3" />}
            <Link href={`/openings/${ancestor.opening.id}`} className="hover:text-ink hover:underline">
              {ancestor.opening.name}
            </Link>
          </span>
        ))}
        tags={orderedStudyTags(opening.tags ?? [], openingTags).map(tag => (
          <Link
            key={tag}
            href={`/dashboard?otag=${encodeURIComponent(tag)}`}
            title={`Every line tagged ${studyTagName(tag, openingTags)}, on the dashboard`}
            className="inline-flex hover:brightness-125"
          >
            <TagPills tags={[tag]} vocabulary={openingTags} />
          </Link>
        ))}
        sub={
          <span className="inline-flex items-center gap-[7px]">
            <ColorDot color={opening.color} size="w-2.5 h-2.5" />
            {opening.color !== 'any' && `As ${COLOR_LABEL[opening.color]}, `}
            {formatMoves(opening.moves)}
          </span>
        }
        actions={
          <>
            <Button kind="default" icon="edit" onClick={() => setForm('edit')}>
              Edit line
            </Button>
            <Button kind="default" href={`/games?opening=${openingId}`}>
              See these games
            </Button>
          </>
        }
      />

      {error && <Notice tone="bad">{error}</Notice>}

      {form && (
        <OpeningForm
          key={form}
          initial={form === 'edit' ? opening : null}
          startWith={form === 'add' ? opening : undefined}
          others={(openings ?? []).filter(entry => form === 'add' || entry.id !== openingId)}
          vocabulary={openingTags}
          onSubmit={save}
          onClose={() => setForm(null)}
        />
      )}

      <div className="grid nav:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4 items-start">
        <MoveTreeBoard
          tree={boardTree}
          path={at}
          onPath={next => setCursor(next.length)}
          orientation={flipped ? (facing === 'white' ? 'black' : 'white') : facing}
          onFlip={() => setFlipped(on => !on)}
        />

        <div className="flex flex-col gap-4 min-w-0">
          {results && results.stats.total > 0 && (
            <StatRow>
              <Stat
                value={`${results.stats.score}%`}
                label={`score, ${results.stats.total} game${results.stats.total === 1 ? '' : 's'}`}
              />
              {results.tally && results.tally.counted > 0 && (
                <Stat value={<Delta value={Math.round(results.tally.net)} />} label="rating" />
              )}
              {results.decidedAt !== null && <Stat value={`Move ${results.decidedAt}`} label="decided, on average" />}
            </StatRow>
          )}

          <Panel
            title="Lines under it"
            flush
            actions={
              <Button kind="default" icon="plus" onClick={() => setForm('add')}>
                Add a line
              </Button>
            }
          >
            {!node || node.children.length === 0 ? (
              <p className="px-5 py-4 text-sm text-ink-3">Save a longer line and it files itself under this one.</p>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th scope="col">Line</th>
                    <th scope="col" className="r">Games</th>
                    <th scope="col" className="hide-m w-1/4">Result</th>
                    <th scope="col" className="r">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {node.children.map(({ opening: line }) => {
                    const stats = results?.under.get(line.id)
                    const played = stats !== undefined && stats.total > 0
                    return (
                      <tr key={line.id}>
                        <th scope="row">
                          <Link href={`/openings/${line.id}`} className="hover:underline">
                            {line.name}
                          </Link>
                          <span className="block text-xs font-normal text-ink-3">
                            {formatMoves(line.moves.slice(opening.ply), opening.ply)}
                          </span>
                        </th>
                        <td className="r">{stats?.total ?? 0}</td>
                        <td className="hide-m">
                          {played && <ResultBar wins={stats.wins} draws={stats.draws} losses={stats.losses} />}
                        </td>
                        <td className="r">{played && `${stats.score}%`}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </Panel>

          <Panel
            title="Studies about this line"
            flush
            actions={
              <Button kind="default" icon="plus" busy={busy} busyLabel="Starting…" onClick={startStudy}>
                New study
              </Button>
            }
          >
            <div className="divide-y divide-line">
              {studiesHere.length === 0 && (
                <p className="px-5 py-4 text-sm text-ink-3">
                  {carriedOver
                    ? 'You wrote about this line before studies existed. A new study brings it across.'
                    : 'Nothing written up yet.'}
                </p>
              )}
              {studiesHere.map(study => (
                <ListRow
                  key={study.id}
                  href={withFrom(`/studies/${study.id}`, here)}
                  lead={<Icon name="study" className="text-ink-3" />}
                  title={study.name}
                  sub={study.description}
                >
                  {study.format === 'fixed' && <Tag>{STUDY_KIND_LABEL[study.kind]}</Tag>}
                </ListRow>
              ))}
            </div>
          </Panel>

          <RepertoireLinks userId={userId} field="openingIds" id={openingId} opening={opening} />

          {waysIn.length > 1 && (
            <Panel title="Other move orders" flush>
              <div className="divide-y divide-line">
                {waysIn.map((line, index) => (
                  <div key={index} className="flex items-baseline gap-3 px-5 py-3 text-sm">
                    <span className="flex-1 min-w-0 text-ink break-words">{formatMoves(line.moves)}</span>
                    {index === 0 && <span className="text-ink-3">Main</span>}
                  </div>
                ))}
              </div>
            </Panel>
          )}

          <ConfirmDelete
            label="Delete line"
            ask={`Delete ${opening.name}?`}
            warning="The games stay. The lines saved under it move up to the line above."
            onConfirm={remove}
            className="self-start"
          />
        </div>
      </div>
    </>
  )
}

export default function OpeningPage() {
  const params = useParams<{ id: string }>()

  return (
    <PageShell title="Opening" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <OpeningBody key={params.id} userId={user.uid} openingId={params.id} />
        </Suspense>
      )}
    </PageShell>
  )
}
