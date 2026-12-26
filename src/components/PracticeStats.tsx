'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Button from '@/components/Button'
import { LoadError, errorText } from '@/components/PageShell'
import { useAddress, type TrainingProps } from '@/components/PracticeHead'
import Panel from '@/components/Section'
import { Stat, StatRow } from '@/components/ui/Figures'
import Segmented from '@/components/ui/Segmented'
import { EmptyState, Skeleton } from '@/components/ui/States'
import { thinkWords } from '@/lib/accuracy'
import { gamePhases } from '@/lib/clocks'
import { buildDrillCards, buildExerciseCards } from '@/lib/drill'
import { getGames, getGuides, getPatterns, getTagGroups } from '@/lib/firestore'
import { drillCards } from '@/lib/internalise'
import { NO_MISTAKE_FILTER, PIECE_LABEL, writeMoveFilter, type MoveFacts } from '@/lib/mistakes'
import { withFrom } from '@/lib/nav'
import { playCardsOf } from '@/lib/pattern-play'
import { hardest, scoreOf, scoresBy, trouble, type Score } from '@/lib/practice-stats'
import { ARC_LABEL } from '@/lib/shape'
import { tagName, type TagGroup } from '@/lib/tags'
import { BREADTH_LABEL, STANDING_LABEL } from '@/lib/verdict'
import type { DrillStat, ExerciseGuide, GameRecord, PatternRecord } from '@/types/chess'

const TOP = 8

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** The ways to split the moves out of your games: the moves filter's rows, so each is a drill. */
const SPLITS = {
  pieces: { label: 'Piece moved', of: (fact: MoveFacts) => fact.piece, name: (key: string) => PIECE_LABEL[key as keyof typeof PIECE_LABEL] },
  phases: {
    label: 'Phase',
    of: (fact: MoveFacts) => fact.phase,
    name: (key: string) => gamePhases().find(phase => phase.label === key)?.name ?? key,
  },
  stood: { label: 'Where you stood', of: (fact: MoveFacts) => fact.stood, name: (key: string) => STANDING_LABEL[key as keyof typeof STANDING_LABEL] },
  breadth: { label: 'What it asked', of: (fact: MoveFacts) => fact.breadth, name: (key: string) => BREADTH_LABEL[key as keyof typeof BREADTH_LABEL] },
  think: { label: 'Time you took', of: (fact: MoveFacts) => fact.thinkBand, name: thinkWords },
  arcs: { label: 'How the game went', of: (fact: MoveFacts) => fact.arc, name: (key: string) => ARC_LABEL[key as keyof typeof ARC_LABEL] },
}
type Split = keyof typeof SPLITS

interface Loaded {
  games: GameRecord[]
  guides: ExerciseGuide[]
  patterns: PatternRecord[]
  vocabulary: TagGroup[]
}

interface Row extends Score {
  key: string
  name: React.ReactNode
  /** The practice it opens, or nothing where there is none to open. */
  query?: string
}

function Right({ correct, attempts }: { correct: number; attempts: number }) {
  if (attempts === 0) return <span className="text-ink-3">None</span>
  const share = correct / attempts
  return <span className={`font-medium ${share < 0.5 ? 'text-loss' : 'text-ink'}`}>{Math.round(share * 100)}%</span>
}

/** Scores as a table, each row the practice for itself. */
function Scores({ what, rows, onPractise }: { what: string; rows: Row[]; onPractise: (query: string) => void }) {
  const [all, setAll] = useState(false)
  return (
    <>
      <table className="tbl">
        <thead>
          <tr>
            <th>{what}</th>
            <th className="r w-[15%]">Right</th>
            <th className="r w-[15%]">Tries</th>
            <th className="r hide-m w-[18%]">Wrong last time</th>
            <th className="w-[1%]" aria-label="Practise" />
          </tr>
        </thead>
        <tbody>
          {(all ? rows : rows.slice(0, TOP)).map(row => (
            <tr key={row.key}>
              <th scope="row">{row.name}</th>
              <td className="r">
                <Right correct={row.correct} attempts={row.attempts} />
              </td>
              <td className="r">{row.attempts}</td>
              <td className="r hide-m">{row.missed}</td>
              <td className="r">
                {row.query && (
                  <Button kind="default" size="sm" onClick={() => onPractise(row.query!)}>
                    Practise
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > TOP && (
        <div className="px-4 nav:px-5 py-2.5 border-t border-line">
          <Button kind="quiet" size="sm" className="-ml-2.5" onClick={() => setAll(now => !now)}>
            {all ? 'Show fewer' : `Show ${rows.length - TOP} more`}
          </Button>
        </div>
      )}
    </>
  )
}

/** Everything you have answered in Practice, read for what goes wrong. */
export default function PracticeStats({
  userId,
  address,
  head,
  onPractise,
}: TrainingProps & { onPractise: (query: string) => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asked, setAsked] = useState(0)
  const [split, setSplit] = useState<Split>('pieces')
  useAddress('drill=stats', address)

  useEffect(() => {
    let live = true
    Promise.all([getGames(userId), getGuides(userId), getPatterns(userId), getTagGroups(userId)])
      .then(([games, guides, patterns, vocabulary]) => {
        if (!live) return
        setLoaded({ games, guides, patterns, vocabulary })
        setError(null)
      })
      .catch(caught => live && setError(errorText(caught, 'Could not load your practice.')))
    return () => {
      live = false
    }
  }, [userId, asked])

  const cards = useMemo(() => {
    if (!loaded) return null
    return {
      games: buildDrillCards(loaded.games),
      play: loaded.patterns.flatMap(playCardsOf),
      internalise: drillCards(loaded.patterns),
      exercises: buildExerciseCards(loaded.guides, { sheet: 'any', solved: 'any', tags: [] }),
    }
  }, [loaded])

  if (!loaded || !cards) {
    return (
      <>
        {head()}
        {error ? <LoadError message={error} onRetry={() => setAsked(count => count + 1)} /> : <Skeleton rows={8} />}
      </>
    )
  }

  const total = scoreOf([...cards.games, ...cards.play, ...cards.internalise, ...cards.exercises])
  if (total.attempts === 0) {
    return (
      <>
        {head()}
        <Panel>
          <EmptyState title="Nothing answered yet" action={<Button onClick={() => onPractise('')}>Start practising</Button>}>
            Once you have practised a few positions, this shows what you keep getting wrong.
          </EmptyState>
        </Panel>
      </>
    )
  }

  /* ---- each kind of training: the ones wrong last time, or all of it when none is */
  const kinds = [
    { key: 'games', name: 'My mistakes', of: scoreOf(cards.games) },
    { key: 'play', name: 'Drill patterns', of: scoreOf(cards.play) },
    { key: 'internalise', name: 'Internalise patterns', of: scoreOf(cards.internalise) },
    { key: 'exercises', name: 'Exercises', of: scoreOf(cards.exercises) },
  ].map(({ key, name, of }): Row => {
    const query = new URLSearchParams({ drill: key })
    if (of.missed > 0) {
      query.set('record', 'missed')
      query.set('start', '1')
      if (key === 'internalise') query.set('when', 'all')
      if (key === 'exercises') query.set('solved', 'any')
    }
    return {
      ...of,
      key,
      name: (
        <>
          {name}
          <span className="block text-xs font-normal text-ink-3">
            {of.tried} of {of.total} tried
          </span>
        </>
      ),
      query: of.total > 0 ? query.toString() : undefined,
    }
  })

  /* ---- tags: mistakes and exercises carry the same ones, so they are scored together */
  const tagged = [...cards.games, ...cards.exercises]
  const byTag = scoresBy(tagged, card => card.tags.map(id => tagName(id, loaded.vocabulary))).map((score): Row => {
    const named = (tags: string[]) => tags.filter(id => tagName(id, loaded.vocabulary) === score.key)
    const inGames = [...new Set(cards.games.flatMap(card => named(card.tags)))]
    const inSheets = [...new Set(cards.exercises.flatMap(card => named(card.tags)))]
    return {
      ...score,
      name: score.key,
      query: (inGames.length > 0
        ? new URLSearchParams({ tags: inGames.join(','), start: '1' })
        : new URLSearchParams({ drill: 'exercises', about: inSheets.join(','), solved: 'any', start: '1' })
      ).toString(),
    }
  })

  /* ---- patterns, a row for each way of training one */
  const named = new Map(loaded.patterns.map(pattern => [pattern.id, pattern.name]))
  const byPattern = [
    { drill: 'play', word: 'Drill', scores: scoresBy(cards.play, card => [card.patternId]) },
    { drill: 'internalise', word: 'Internalise', scores: scoresBy(cards.internalise, card => [card.patternId]) },
  ]
    .flatMap(({ drill, word, scores }) =>
      scores.map((score): Row => ({
        ...score,
        key: `${drill}:${score.key}`,
        name: (
          <>
            {named.get(score.key)}
            <span className="block text-xs font-normal text-ink-3">{word}</span>
          </>
        ),
        query: new URLSearchParams({ drill, pattern: score.key, start: '1', ...(drill === 'internalise' && { when: 'all' }) }).toString(),
      })),
    )
    .sort((a, b) => trouble(b) - trouble(a) || b.attempts - a.attempts)

  /* ---- the moves out of your games, split the way the moves filter is */
  const { of, name } = SPLITS[split]
  const byMove = scoresBy(cards.games, card => [card.facts && of(card.facts)]).map((score): Row => ({
    ...score,
    name: sentence(name(score.key)),
    query: new URLSearchParams({ ...writeMoveFilter({ ...NO_MISTAKE_FILTER, [split]: [score.key] }), start: '1' }).toString(),
  }))

  /* ---- the single things missed most, whatever they came from */
  const things: { key: string; stat: DrillStat | null; name: string; sub: string; href: string }[] = [
    ...cards.games.map(card => ({
      key: card.key,
      stat: card.stat,
      name: `${card.moveNumber}${card.color === 'white' ? '.' : '...'}${card.played}${card.playedTag ?? ''}`,
      sub: `Against ${card.opponent}`,
      href: `/games/${card.gameId}`,
    })),
    ...cards.exercises.map(card => ({
      key: card.key,
      stat: card.stat,
      name: card.origin!.title,
      sub: card.origin!.guideName,
      href: `/guides/${card.gameId}`,
    })),
    ...cards.play.map(card => ({
      key: `play:${card.key}`,
      stat: card.stat,
      name: card.name,
      sub: card.goal === 'win' ? 'Drill, to win' : 'Drill, to hold the draw',
      href: `/patterns/${card.patternId}`,
    })),
    ...cards.internalise.map(card => ({
      key: `internalise:${card.key}`,
      stat: card.stat,
      name: card.patternName,
      sub: card.kind === 'boundary' ? card.text : card.title || 'Its line',
      href: `/patterns/${card.patternId}`,
    })),
  ]
  const worst = hardest(things, 10)

  return (
    <>
      {head()}
      <StatRow>
        <Stat value={total.attempts} label="answers" />
        <Stat value={`${Math.round((total.correct / total.attempts) * 100)}%`} label="right" />
        <Stat value={total.missed} label="wrong last time" title="Things whose latest answer was wrong" />
        <Stat value={total.total - total.tried} label="not tried yet" />
      </StatRow>

      <Panel flush title="By kind of training">
        <Scores what="Training" rows={kinds} onPractise={onPractise} />
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2 items-start">
        <Panel flush title="Tags you miss most">
          {byTag.length > 0 ? (
            <Scores what="Tag" rows={byTag} onPractise={onPractise} />
          ) : (
            <p className="px-4 nav:px-5 py-4 text-sm text-ink-3">Tag your mistakes and exercises, and practise them, to see this.</p>
          )}
        </Panel>
        <Panel flush title="Patterns you miss most">
          {byPattern.length > 0 ? (
            <Scores what="Pattern" rows={byPattern} onPractise={onPractise} />
          ) : (
            <p className="px-4 nav:px-5 py-4 text-sm text-ink-3">Drill or internalise a pattern to see this.</p>
          )}
        </Panel>
      </div>

      <Panel flush title="Moves you miss most">
        <div className="px-4 nav:px-5 py-3.5 border-b border-line">
          <Segmented<Split>
            label="Split the moves by"
            options={(Object.keys(SPLITS) as Split[]).map(value => ({ value, label: SPLITS[value].label }))}
            value={split}
            onChange={setSplit}
          />
        </div>
        {byMove.length > 0 ? (
          <Scores key={split} what={SPLITS[split].label} rows={byMove} onPractise={onPractise} />
        ) : (
          <p className="px-4 nav:px-5 py-4 text-sm text-ink-3">Practise your mistakes to see this.</p>
        )}
      </Panel>

      {worst.length > 0 && (
        <Panel flush title="What you get wrong most">
          <table className="tbl">
            <thead>
              <tr>
                <th>Position or question</th>
                <th className="r w-[18%]">Right</th>
                <th className="r w-[18%]">Last answer</th>
              </tr>
            </thead>
            <tbody>
              {worst.map(({ key, stat, name: title, sub, href }) => (
                <tr key={key}>
                  <th scope="row">
                    <Link href={withFrom(href, '/learn?drill=stats')} className="font-semibold hover:underline">
                      {title}
                    </Link>
                    <span className="block text-xs font-normal text-ink-3">{sub}</span>
                  </th>
                  <td className="r">
                    {stat.correct} of {stat.attempts}
                  </td>
                  <td className={`r ${stat.lastCorrect ? 'text-win' : 'text-loss'}`}>{stat.lastCorrect ? 'Right' : 'Wrong'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </>
  )
}
