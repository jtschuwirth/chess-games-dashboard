'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import PatternForm from '@/components/PatternForm'
import PatternStudy from '@/components/PatternStudy'
import BackLink from '@/components/BackLink'
import { withFrom } from '@/lib/nav'
import {
  deletePattern,
  getGames,
  getOpenings,
  getPatternTags,
  getPatterns,
  updatePattern,
} from '@/lib/firestore'
import ColorDot from '@/components/ColorDot'
import { gamesTagged, lineHasContent, normalizePattern } from '@/lib/pattern'
import { orderedStudyTags, studyTagName, studyTagPill, type StudyTag } from '@/lib/study-tags'
import { trainableMistakes } from '@/lib/review'
import type { GameRecord, NewPattern, OpeningLine, PatternRecord } from '@/types/chess'

function PatternBody({ userId, patternId }: { userId: string; patternId: string }) {
  const router = useRouter()
  const [pattern, setPattern] = useState<PatternRecord | null>(null)
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [games, setGames] = useState<GameRecord[]>([])
  const [vocabulary, setVocabulary] = useState<StudyTag[]>([])
  const [missing, setMissing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  /** Whether Delete has been pressed once and is waiting to be meant. */
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true

    Promise.all([
      getPatterns(userId),
      getOpenings(userId),
      getGames(userId),
      getPatternTags(userId, { onFresh: fresh => live && setVocabulary(fresh) }),
    ])
      .then(([loadedPatterns, loadedOpenings, loadedGames, loadedTags]) => {
        if (!live) return
        const found = loadedPatterns.find(entry => entry.id === patternId) ?? null
        setPattern(found)
        setMissing(found === null)
        setOpenings(loadedOpenings)
        setGames(loadedGames)
        setVocabulary(loadedTags)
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
      setPattern(normalizePattern({ ...next, id: patternId } as PatternRecord))
      setEditing(false)
      setError(null)
    } catch (caught) {
      setError(errorText(caught, 'Could not save that pattern.'))
    } finally {
      setBusy(false)
    }
  }

  /**
   * Deleting asks first, and asks in place rather than in a dialog.
   *
   * It used to go on the first click. A write-up is the only copy of work you typed —
   * the method's answers, the lines, the comments on them — and nothing here can undo
   * it, so a mis-click next to Edit cost the lot. The second press is the confirmation,
   * which keeps it one control rather than a modal to dismiss.
   */
  async function handleDelete() {
    if (!confirming) {
      setConfirming(true)
      return
    }

    setBusy(true)
    try {
      await deletePattern(userId, patternId)
      router.push('/patterns')
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that pattern.'))
      setConfirming(false)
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

  if (error && pattern === null && !missing) {
    return <LoadError message={error} onRetry={() => setReload(n => n + 1)} />
  }

  if (missing) {
    return (
      <div className="py-16 flex flex-col items-center gap-3">
        <p className="text-sm text-zinc-500">That pattern is not there any more.</p>
        <Link href="/patterns" className="text-sm text-zinc-300 underline">
          Back to patterns
        </Link>
      </div>
    )
  }

  if (!pattern) {
    return (
      <div className="py-16 flex justify-center">
        <Spinner size="w-6 h-6" />
      </div>
    )
  }

  if (editing) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink fallback={{ href: '/patterns', label: 'All patterns' }} />
        <PatternForm
          initial={pattern}
          openings={openings}
          vocabulary={vocabulary}
          busy={busy}
          onSubmit={handleSave}
          onCancel={() => setEditing(false)}
        />
        {error && <p className="text-xs text-red-400">{error}</p>}
      </div>
    )
  }

  const examples = pattern.examples.filter(lineHasContent)
  const studied = { ...pattern, examples }

  return (
    <div className="flex flex-col gap-6">
      <BackLink fallback={{ href: '/patterns', label: 'All patterns' }} />

      {/*
        The whole identity of the write-up in one band: what it is called, what it is
        filed under, and where it turns up. The openings used to be a boxed section of
        their own further down, which gave a line of pills the same weight as a question
        of the method — they are a label on the pattern, not something to study.
      */}
      <div className="flex flex-col gap-3 border-b border-zinc-800 pb-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 flex-wrap min-w-0">
            <h2 className="text-2xl font-semibold text-zinc-100">{pattern.name}</h2>
            {orderedStudyTags(pattern.tags, vocabulary).map(tag => (
              <Link
                key={tag}
                href={`/patterns?tag=${encodeURIComponent(tag)}`}
                title={`Every pattern tagged ${studyTagName(tag, vocabulary)}`}
                className={`text-[11px] px-2 py-0.5 rounded-full border hover:brightness-125 transition ${studyTagPill(tag, vocabulary)}`}
              >
                {studyTagName(tag, vocabulary)}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setEditing(true)}
              className="px-3 py-1.5 text-xs font-medium bg-zinc-800 text-zinc-100 rounded-lg hover:bg-zinc-700 transition-colors"
            >
              Edit
            </button>
            <button
              onClick={handleDelete}
              disabled={busy}
              title={confirming ? 'This cannot be undone' : undefined}
              className={`text-xs transition-colors disabled:opacity-40 ${
                confirming ? 'text-red-400 font-medium' : 'text-zinc-600 hover:text-red-400'
              }`}
            >
              {confirming ? 'Really delete?' : 'Delete'}
            </button>
            {confirming && (
              <button
                onClick={() => setConfirming(false)}
                className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
              >
                Keep
              </button>
            )}
          </div>
        </div>

        {linkedOpenings.length > 0 && (
          <div className="flex gap-1.5 flex-wrap items-center">
            <span className="text-xs text-zinc-600">turns up in</span>
            {linkedOpenings.map(opening => (
              <Link
                key={opening.id}
                href={`/dashboard?opening=${opening.id}`}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-zinc-800 bg-zinc-950/60 text-xs text-zinc-400 hover:border-zinc-600 hover:text-zinc-100 transition-colors"
              >
                {/* a pill is already a shape, so the colour is a dot inside it rather
                    than a bracket widening the name it belongs to */}
                <ColorDot color={opening.color} />
                {opening.name}
              </Link>
            ))}
          </div>
        )}
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      <PatternStudy pattern={studied} onTakeApart={() => setEditing(true)} />

      {/*
        Last, and quiet when it is empty. It is a record of what this idea has cost, not
        part of learning the idea — so it reads as a footnote rather than as a fifth
        question.
      */}
      <div className="border-t border-zinc-800 pt-5 flex flex-col gap-2">
        <h3 className="text-xs uppercase tracking-wide text-zinc-500">
          Games where this could have been used
          {flagged.length > 0 && <span className="text-zinc-600"> · {flagged.length}</span>}
        </h3>
        {flagged.length === 0 ? (
          <p className="text-sm text-zinc-600">
            Nothing tagged with this yet — it shows up in the review form under Patterns.
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-zinc-800">
            {flagged.map(game => {
              const moves = trainableMistakes(game.review)
                .filter(mistake => mistake.tags.includes(pattern.name.trim().toLowerCase()))
                .map(mistake => mistake.san)

              return (
                <Link
                  key={game.id}
                  href={withFrom(`/games/${game.id}`, `/patterns/${patternId}`)}
                  className="flex items-center justify-between gap-3 py-2 text-sm hover:bg-zinc-800/50 -mx-2 px-2 rounded transition-colors"
                >
                  <span className="text-zinc-300 min-w-0 truncate">
                    vs {game.opponent}
                    <span className="text-zinc-600"> · {new Date(game.playedAt).toLocaleDateString()}</span>
                  </span>
                  <span className="font-mono text-xs text-zinc-500 shrink-0">
                    {moves.join(', ')}
                  </span>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export default function PatternPage() {
  const params = useParams<{ id: string }>()

  return (
    <PageShell title="Pattern" wide>
      {user => <PatternBody key={params.id} userId={user.uid} patternId={params.id} />}
    </PageShell>
  )
}
