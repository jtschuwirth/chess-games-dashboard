'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import PatternForm from '@/components/PatternForm'
import PatternStudy from '@/components/PatternStudy'
import { ExampleDrillRows } from '@/components/DrillGoalRow'
import InternaliseRow from '@/components/InternaliseRow'
import PlayFromHere from '@/components/PlayFromHere'
import TagPractice from '@/components/TagPractice'
import Button from '@/components/Button'
import Panel from '@/components/Section'
import TagPills from '@/components/TagPills'
import { LINK } from '@/components/ui'
import { ListRow } from '@/components/ui/Library'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import { formatDate } from '@/lib/days'
import { cardsOf } from '@/lib/internalise'
import { playCardsOf } from '@/lib/pattern-play'
import { useCrumb } from '@/lib/use-crumb'
import { withFrom } from '@/lib/nav'
import {
  deletePattern,
  getGames,
  getOpenings,
  getPatternTags,
  getPatterns,
  savePatternPractice,
  setExampleDrill,
  setPatternDrillOff,
  updatePattern,
} from '@/lib/firestore'
import ColorDot from '@/components/ColorDot'
import { gamesTagged, lineHasContent, normalizePattern, withExampleDrill } from '@/lib/pattern'
import { orderedStudyTags, studyTagName, type StudyTag } from '@/lib/study-tags'
import { withTry } from '@/lib/practice'
import { trainableMistakes } from '@/lib/review'
import { answersTwice } from '@/lib/changed-reads'
import type { GameRecord, NewPattern, OpeningLine, PatternRecord } from '@/types/chess'
import ConfirmDelete from '@/components/ConfirmDelete'

function PatternBody({ userId, patternId }: { userId: string; patternId: string }) {
  const router = useRouter()
  const [pattern, setPattern] = useState<PatternRecord | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [games, setGames] = useState<GameRecord[]>([])
  const [vocabulary, setVocabulary] = useState<StudyTag[]>([])
  const [missing, setMissing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true

    const vocabularyRead = answersTwice<StudyTag[]>(fresh => live && setVocabulary(fresh))
    Promise.all([
      getPatterns(userId),
      getOpenings(userId),
      getGames(userId),
      getPatternTags(userId, vocabularyRead),
    ])
      .then(([loadedPatterns, loadedOpenings, loadedGames, loadedTags]) => {
        if (!live) return
        const found = loadedPatterns.find(entry => entry.id === patternId) ?? null
        setPattern(found)
        setMissing(found === null)
        setOpenings(loadedOpenings)
        setGames(loadedGames)
        vocabularyRead.first(loadedTags)
        setError(null)
      })
      .catch(caught => {
        if (!live) return
        setError(errorText(caught, 'Could not load this pattern.'))
      })

    return () => {
      live = false
    }
  }, [userId, patternId, reload])

  async function handleSave(next: NewPattern) {
    setBusy(true)
    try {
      await updatePattern(userId, patternId, next)
      // the form knows nothing of these, and saving leaves them on the document
      const { practice, drills, drillOff } = pattern ?? {}
      setPattern(normalizePattern({ ...next, id: patternId, practice, drills, drillOff } as PatternRecord))
      setEditing(false)
      setError(null)
    } catch (caught) {
      setError(errorText(caught, 'Could not save that pattern.'))
    } finally {
      setBusy(false)
    }
  }

  /** Shows a change at once, and takes back that field alone if it could not be kept. */
  async function change<K extends 'examples' | 'drillOff'>(
    field: K,
    next: PatternRecord[K],
    save: () => Promise<void>,
  ) {
    const before = pattern?.[field]
    setPattern(current => current && { ...current, [field]: next })
    try {
      await save()
      setError(null)
    } catch (caught) {
      setPattern(current => current && { ...current, [field]: before })
      setError(errorText(caught, 'Could not change that.'))
    }
  }

  async function handleDelete() {
    setBusy(true)
    try {
      await deletePattern(userId, patternId)
      router.push('/patterns')
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that pattern.'))
      setBusy(false)
    }
  }

  /** The games whose review reached for this pattern, newest first. */
  const flagged = useMemo(
    () =>
      pattern
        ? gamesTagged(games, pattern).sort((a, b) => b.playedAt - a.playedAt)
        : [],
    [games, pattern],
  )

  const linkedOpenings = useMemo(
    () => openings.filter(opening => pattern?.openingIds.includes(opening.id)),
    [openings, pattern],
  )

  const crumb = useCrumb({ href: '/patterns', label: 'Patterns' })

  if (error && pattern === null && !missing) {
    return <LoadError message={error} onRetry={() => setReload(n => n + 1)} />
  }
  if (missing) {
    return (
      <EmptyState title="This pattern is gone" action={<Button href="/patterns">Back to patterns</Button>}>
        It was deleted, or the link is wrong.
      </EmptyState>
    )
  }
  if (!pattern) return <Skeleton rows={8} />

  if (editing) {
    return (
      <>
        <PageHeader title={`Edit ${pattern.name}`} crumb={crumb} />
        {error && <Notice tone="bad">{error}</Notice>}
        <PatternForm
          initial={pattern}
          openings={openings}
          vocabulary={vocabulary}
          busy={busy}
          onSubmit={handleSave}
          onCancel={() => setEditing(false)}
        />
      </>
    )
  }

  const { examples } = pattern
  // the examples keep their place in the list, which is what a goal is set by
  const studied = examples.every(lineHasContent) ? pattern : { ...pattern, examples: examples.filter(lineHasContent) }

  return (
    <>
      <PageHeader
        title={pattern.name}
        crumb={crumb}
        tags={orderedStudyTags(pattern.tags, vocabulary).map(tag => (
          <Link
            key={tag}
            href={`/patterns?tag=${encodeURIComponent(tag)}`}
            title={`Every pattern tagged ${studyTagName(tag, vocabulary)}`}
            className="inline-flex hover:brightness-125"
          >
            <TagPills tags={[tag]} vocabulary={vocabulary} />
          </Link>
        ))}
        sub={
          linkedOpenings.length > 0 && (
            <span className="flex items-center gap-x-3 gap-y-1 flex-wrap">
              Turns up in
              {linkedOpenings.map(opening => (
                <Link key={opening.id} href={`/openings/${opening.id}`} className={`${LINK} inline-flex items-center gap-1.5`}>
                  <ColorDot color={opening.color} />
                  {opening.name}
                </Link>
              ))}
            </span>
          )
        }
        actions={
          <>
            <Button kind="default" icon="edit" onClick={() => setEditing(true)}>
              Edit
            </Button>
            {cardsOf(pattern).length > 0 && (
              <Button
                kind="default"
                href={withFrom(`/learn?drill=internalise&pattern=${patternId}&start=1`, `/patterns/${patternId}`)}
              >
                Internalise
              </Button>
            )}
            {playCardsOf(pattern).length > 0 && (
              <Button
                icon="target"
                href={withFrom(`/learn?drill=play&pattern=${patternId}&start=1`, `/patterns/${patternId}`)}
              >
                Drill this pattern
              </Button>
            )}
          </>
        }
      />

      {error && <Notice tone="bad">{error}</Notice>}

      <PatternStudy
        pattern={studied}
        onTakeApart={() => setEditing(true)}
        under={index => (
          <ExampleDrillRows
            line={examples[index] ?? {}}
            onChange={changes =>
              change('examples', withExampleDrill(examples, index, changes), () =>
                setExampleDrill(userId, patternId, index, changes),
              )
            }
          />
        )}
        playFrom={(startFen, line, color) => (
          <PlayFromHere
            practice={pattern.practice}
            color={color}
            startFen={startFen}
            line={line}
            cp={null}
            onPlayed={played => {
              setPattern(current => current && withTry([current], patternId, played)[0])
              return savePatternPractice(userId, patternId, played)
            }}
          />
        )}
      >
        {(pattern.drillOff || cardsOf(pattern).length > 0) && (
          <Panel title="Training">
            <InternaliseRow
              off={Boolean(pattern.drillOff)}
              onChange={off =>
                change('drillOff', off ? true : undefined, () => setPatternDrillOff(userId, patternId, off))
              }
            />
          </Panel>
        )}
        <Panel title="Games where you missed it" flush>
          {flagged.length === 0 ? (
            <p className="px-5 py-4 text-sm text-ink-3">
              None linked yet. Link this pattern to a mistake in a review and the game shows here.
            </p>
          ) : (
            <div className="divide-y divide-line">
              {flagged.map(game => (
                <ListRow
                  key={game.id}
                  href={withFrom(`/games/${game.id}`, `/patterns/${patternId}`)}
                  title={game.opponent}
                  sub={formatDate(game.playedAt)}
                >
                  <span className="text-sm text-ink-2">
                    {trainableMistakes(game.review)
                      .filter(
                        mistake =>
                          mistake.patternIds?.includes(patternId) ||
                          mistake.tags.includes(pattern.name.trim().toLowerCase()),
                      )
                      .map(mistake => mistake.san)
                      .join(', ')}
                  </span>
                </ListRow>
              ))}
            </div>
          )}
        </Panel>
        <TagPractice userId={userId} field="patternIds" id={patternId} />
      </PatternStudy>

      <div>
        <ConfirmDelete
          onConfirm={handleDelete}
          disabled={busy}
          label="Delete pattern"
          ask={`Delete ${pattern.name}?`}
          warning="The answers, the examples, the drill record and your practice games go with it."
        />
      </div>
    </>
  )
}

export default function PatternPage() {
  const params = useParams<{ id: string }>()

  return (
    <PageShell title="Pattern" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <PatternBody key={params.id} userId={user.uid} patternId={params.id} />
        </Suspense>
      )}
    </PageShell>
  )
}
