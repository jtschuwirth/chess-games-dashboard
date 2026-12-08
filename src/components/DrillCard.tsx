'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import Board from '@/components/Board'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import DrillReview from '@/components/DrillReview'
import {
  addLine,
  emptyTree,
  fenAt,
  plyCount,
  sansAlong,
  type MoveTree,
  type Path,
} from '@/lib/movetree'
import { withFrom } from '@/lib/nav'
import { Spinner } from '@/components/PageShell'
import { formatLine, playMove, plyLabel, sanFromUci } from '@/lib/board'
import { ENGINE_DEPTH, classifyMove } from '@/lib/analysis'
import { analyzeLines, analyzePosition, bestOf, search, type Search } from '@/lib/engine'
import {
  betterMovesOf,
  firstMoveOf,
  formatEval,
  isFault,
  markColor,
  playableMoves,
  refutationStep,
} from '@/lib/review'
import {
  DRILL_LINES,
  holdingMoves,
  isPass,
  judgeAttempt,
  judgeExercise,
  judgeFollowUp,
  lineFor,
  recordAttempt,
  stepsAlong,
  type DrillCard,
  type DrillStep,
  type DrillVerdict,
} from '@/lib/drill'
import { saveDrillResult, saveExerciseDrill } from '@/lib/firestore'
import type { TagGroup } from '@/lib/tags'
import type { DrillStat, GameReview } from '@/types/chess'

const VERDICT_TEXT: Record<DrillVerdict, { label: string; className: string }> = {
  yours: {
    label: 'That is the move you found in review.',
    className: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
  },
  engine: {
    label: "That is the engine's first choice.",
    className: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
  },
  holds: {
    label: 'Not one you wrote down, but it holds.',
    className: 'text-sky-300 border-sky-500/40 bg-sky-500/10',
  },
  miss: {
    label: 'That gives something away.',
    className: 'text-red-400 border-red-500/40 bg-red-500/10',
  },
}

/**
 * The same four verdicts said about an exercise.
 *
 * A puzzle has an answer, so `holds` is not one of them — `judgeExercise` never returns
 * it — and a miss is not "you gave something away" but "that is not the idea", which on
 * a winning position is usually a move that gives away nothing at all.
 */
const EXERCISE_TEXT: Partial<Record<DrillVerdict, { label: string; className: string }>> = {
  yours: {
    label: 'That is your solution.',
    className: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
  },
  engine: {
    label: "Not what you wrote, but it is the engine's first choice.",
    className: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
  },
  miss: {
    label: 'That is not the idea.',
    className: 'text-red-400 border-red-500/40 bg-red-500/10',
  },
}

interface Answer {
  san: string
  verdict: DrillVerdict
  /**
   * What the move was worth, or null when nothing was measured for it.
   *
   * A move you wrote down in review is judged without the engine — the answer was
   * already on disk — so there is no number for it until the prefetch lands, and the
   * readout simply says nothing rather than waiting for one. `giveUp` has none either.
   */
  cpAfter: number | null
  /** The mark it earned, so the board can pin it to the square the move landed on. */
  mark?: string
  /** Where it landed, which is where that mark goes. */
  square?: string
}

/**
 * How far a forcing line may be asked for past the move itself.
 *
 * A cap rather than a rule about the position: the chain only continues while every
 * reply is forced and only one move holds, so in practice it stops of its own accord —
 * but a drill that could ask fifteen questions off one card is a drill nobody finishes.
 */
const MAX_FORCED = 3

/**
 * How far ahead the engine is run while you are thinking.
 *
 * Four plies is your move, their answer, your answer to that and their reply — which is
 * the whole of what `Show solution` reveals in its first two presses and the whole of
 * what the forcing follow-up needs to ask its question.
 */
const PRELOAD_PLIES = 4

/**
 * One multi-line search of the position on the board, which is the whole of what the
 * card needs to judge an answer.
 *
 * It used to be a single-line reading, and committing a move then cost a **second**
 * search of the position that move led to — a second and a half of staring at
 * "Checking…" for a question the first search had very nearly already answered. A
 * `MultiPV` search scores its candidates against each other in one go, so for any move
 * among them the answer is already here: `moves[0].cp` is what best play is worth and
 * the matching candidate's `cp` is what your move is worth, both from your side and both
 * at `ENGINE_DEPTH`.
 *
 * That they come from **one** search is the part that matters beyond speed. Comparing a
 * number from one search against a number from another is the trap `reconcile` exists to
 * undo one layer down, and the drill was quietly making it on every answer.
 */
interface Reading {
  fen: string
  /** Best first, each with the SAN it plays and what it is worth to you. */
  moves: { san: string | null; cp: number }[]
}

/**
 * The engine's candidates for a position, in the shape this card reads them in.
 *
 * It is a function rather than only the prefetch effect because a move played before
 * the prefetch lands still has to be judged, and `analyzeLines` is cached by FEN and
 * line count — so asking twice costs one search.
 */
async function readLines(fen: string): Promise<Reading> {
  const candidates = await analyzeLines(fen, ENGINE_DEPTH, DRILL_LINES)
  return {
    fen,
    moves: candidates.moves.map(move => ({ san: sanFromUci(fen, move.uci), cp: move.cp })),
  }
}

/** The first step of any card: the position the game was actually in. */
function openingStep(card: DrillCard): DrillStep {
  return { fen: card.fen, reply: null, expected: '', ply: card.ply, highlight: [] }
}

/**
 * One position put back in front of you, with the answer withheld. You have to find a
 * move that holds — one of your own alternatives, the engine's, or anything else that
 * gives nothing away — and only then does the position tell you what happened.
 *
 * **When the answer is one of your own lines and that line runs on, so does the drill.**
 * A line of four plies is a plan you were counting on, and producing its first move is
 * not the same as having it: the reply you wrote for them is played and you are asked
 * what you do about it. The sequence ends when the line does, when you leave it with
 * something else that holds, or when something gives way — and only then is the attempt
 * recorded, correct only if every step of it held. That is stricter than it was, which is
 * the point: a position where you find the move and then lose the thread is not one you
 * have learned.
 *
 * Each step is judged by the rule that judged the first, against the engine read on that
 * step's own position. One search per step, fetched while you think.
 */
export default function DrillCardView({
  userId,
  card,
  position,
  total,
  review,
  tagGroups,
  patternTags,
  onAnswered,
  onReviewed,
  onNext,
}: {
  userId: string
  card: DrillCard
  position: number
  total: number
  /**
   * The review on the game this position came out of, which is what the write-up below
   * is read from and written into. Absent on an exercise, which came off a sheet.
   */
  review?: GameReview | null
  tagGroups?: TagGroup[]
  patternTags?: string[]
  onAnswered: (stat: DrillStat, correct: boolean) => void
  /** The review as it now stands, so the card and the page agree about it. */
  onReviewed?: (review: GameReview | null) => void
  onNext: () => void
}) {
  /* the page this card is on, so a link out of it knows the way back to here */
  const here = usePathname() ?? ''
  /** The move standing on the board, in SAN, put there by playing it. */
  const [input, setInput] = useState('')
  /*
    Keyed by the position it was read for, and the reading in force is derived from that
    rather than cleared when the step moves. Clearing it in the effect is a synchronous
    setState during an effect — the rule a plan week's fold already follows — and it would
    also flash the previous step's number onto the new position for a frame.
  */
  const [reading, setReading] = useState<Reading | null>(null)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /**
   * The board once you have answered: a tree you can play on, step back through and
   * branch, rather than the position you were asked about.
   *
   * It is null until something is put on it, so the base position is read at the point
   * it is needed rather than captured at mount — a card can walk several steps before
   * it is answered, and the position to analyse is the one you ended on.
   */
  const [tree, setTree] = useState<MoveTree | null>(null)
  const [path, setPath] = useState<Path>([])
  /** How far the engine's own line has been walked, as a path into that tree. */
  const [solutionPath, setSolutionPath] = useState<Path>([])
  const [walking, setWalking] = useState(false)
  /** The preload in flight, so answering can get in front of it. */
  const preloading = useRef<Search | null>(null)

  /*
   * The walk down your own line. It is one step until an answer puts you on a line that
   * runs further, at which point the rest of it is known and the card keeps going.
   */
  const [steps, setSteps] = useState<DrillStep[]>(() => [openingStep(card)])
  const [stepIndex, setStepIndex] = useState(0)
  /** What you have played so far this card, for the board's own record of it. */
  const [sequence, setSequence] = useState<Answer[]>([])

  const step = steps[stepIndex]
  const fen = step.fen

  /**
   * The engine's own answer, fetched while you think rather than after you commit.
   * Nothing is reset here: the page keys this component by position, so each one
   * arrives with fresh state already.
   *
   * `DRILL_LINES` of them, so that committing an answer is usually free — see `Reading`.
   *
   * **And then the line behind it**, `PRELOAD_PLIES` deep, because the thinking time is
   * free engine time: a search a second and a half long costs nothing while you are
   * staring at the board and costs you the wait if it is asked for after you have
   * pressed. It warms the same FEN cache `Show solution` and the forcing follow-up
   * read, so both are usually instant.
   *
   * It is **called off the moment you answer**. The queue is first in, first out, so a
   * preload still running would otherwise put four searches in front of the one that
   * judges your move — which is the one thing you are waiting for.
   */
  useEffect(() => {
    let cancelled = false

    async function preload() {
      const read = await readLines(fen)
      if (cancelled) return
      setReading(read)

      let at = fen
      for (let ply = 0; ply < PRELOAD_PLIES; ply++) {
        if (cancelled) return
        const running = search(at, ENGINE_DEPTH)
        preloading.current = running
        const evaluation = bestOf(await running.promise)
        preloading.current = null
        if (cancelled) return

        const move = playMove(at, sanFromUci(at, evaluation.bestMoveUci) ?? '')
        // the end of the game is the end of the line rather than an error
        if (!move) return
        at = move.fen
      }
    }

    preload().catch(() => {
      // a called-off preload is the ordinary way this ends; a real failure is only
      // worth saying when it was the position itself that could not be read
      if (!cancelled && !reading) setError('The engine could not read this position.')
    })

    return () => {
      cancelled = true
      preloading.current?.cancel()
      preloading.current = null
    }
    // `reading` is read only to decide whether a failure is worth reporting
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen])

  /** Only ever the reading for the position on the board right now. */
  const reads = reading && reading.fen === fen ? reading : null
  /** What best play is worth here, which is what every candidate is measured against. */
  const best = reads?.moves[0] ?? null
  const played = playMove(fen, input)
  /** The move on the board while the engine is judging it. */
  const proposed = answer ? null : played
  const base = useMemo(() => emptyTree(fen), [fen])
  /** The analysis board's tree: what you have played, with the engine's line in it. */
  const board = tree ?? base
  /** The engine's line so far, which is the path it was added along. */
  const solution = sansAlong(board, solutionPath)

  /**
   * The move your own writing plays here — your review's line, or the exercise's
   * solution.
   *
   * It is what makes an answer free: the judgement is a string comparison against
   * something already on disk, so there is nothing to wait for and nothing to search.
   * That is the common case on a reviewed position, and it used to cost two engine
   * searches to confirm what the review had already recorded.
   */
  const written =
    card.from === 'exercise'
      ? stepIndex === 0
        ? (card.proposed[0]?.line[0] ?? '')
        : step.expected
      : stepIndex === 0
        ? null
        : step.expected
  const isWrittenMove = (san: string) =>
    written !== null ? san === written : card.proposed.some(move => firstMoveOf(move) === san)

  /**
   * **Playing the move is answering.** There was an Answer button under the board and a
   * take it back beside it, on the reasoning that an attempt is recorded either way it
   * goes, so a slipped piece must not count as a miss. In use the second press is the
   * one nobody wants: you do not reach for a piece until you have decided, and the
   * board is the one place you can see that you have.
   *
   * It takes the move rather than reading `input`, because the board hands it over in
   * the same breath as setting it and state is not there yet — and it *waits* for the
   * reading rather than refusing, which is what the disabled button used to do. The
   * move sits on the board with the spinner beside it until the search lands.
   */
  async function submit(san: string) {
    const played = playMove(fen, san)
    if (!played || answer || checking) return

    // your move goes to the front of the queue, ahead of whatever is being read ahead
    preloading.current?.cancel()
    preloading.current = null

    setChecking(true)
    setError(null)
    try {
      // every other answer is measured against the reading, so it has to be here
      const isWritten = isWrittenMove(san)
      const read = reads ?? (isWritten ? null : await readLines(fen))
      if (read && read !== reads) setReading(read)
      const best = read?.moves[0] ?? null
      /*
       * The engine's moves this card will accept, which on a game position is every one
       * of its candidates that holds rather than only the first. A sharp position
       * narrows that back to one by itself, so it is filtered rather than taken on trust.
       */
      const engineMoves = read ? holdingMoves(read.moves) : []
      /*
       * The search already scored this move if it was one of its candidates, and then
       * there is nothing to wait for: it is the same search at the same depth, which is
       * the comparison a second search could only approximate. A move outside the top
       * `DRILL_LINES` still costs one — that is the honest limit of the prefetch, and it
       * is the case where you played something the engine did not consider.
       *
       * A move you wrote down costs nothing at all, not even the prefetch: the verdict is
       * a comparison against your own line, so it is `yours` whatever the engine thinks,
       * and the number beside it is a readout rather than part of the judgement.
       */
      const candidate = reads?.moves.find(move => move.san === played.san)
      const cpAfter =
        candidate?.cp ??
        (isWritten
          ? null
          : // scored for your opponent, who is to move after yours
            -(await analyzePosition(played.fen, ENGINE_DEPTH)).cp)
      const tag =
        best && cpAfter !== null ? classifyMove(best.cp, cpAfter, false) : ''
      /*
       * An exercise is judged against the solution at every step, including the first:
       * the whole of it is the answer, and accepting the search's other choices would
       * pass you for declining the idea the sheet is about. A game position is judged by
       * whether the move holds, which is the rule that has always marked these.
       */
      const verdict =
        card.from === 'exercise'
          ? judgeExercise(
              stepIndex === 0 ? (card.proposed[0]?.line[0] ?? '') : step.expected,
              played.san,
              best?.san ?? null,
            )
          : stepIndex === 0
            ? judgeAttempt(card, played.san, engineMoves, tag)
            : judgeFollowUp(step.expected, played.san, engineMoves, tag)

      const result: Answer = {
        san: played.san,
        verdict,
        cpAfter,
        mark: tag || undefined,
        square: played.to,
      }
      const attempts = [...sequence, result]
      setSequence(attempts)

      /*
       * The first answer is what picks the line, since the line is chosen by what you
       * played rather than given to you — and a card showing its line in advance would
       * be a card showing its answer.
       */
      const walk =
        stepIndex === 0 && verdict === 'yours'
          ? stepsAlong(card.fen, card.ply, lineFor(card, played.san) ?? [])
          : steps

      // leaving the line ends it: there is no continuation of yours left to ask for
      let walked = walk
      let more = verdict === 'yours' && stepIndex + 1 < walk.length

      /*
       * **A forcing line is asked for even where nothing is written.** The first move of
       * a combination is not evidence that you have it — half the point of a sacrifice is
       * the move after the recapture — and a card with no review line stopped at the
       * first move because there was no line to walk.
       *
       * So where the reply is forced and exactly one move holds after it, that move is
       * the next question. "Exactly one" is `holdingMoves`, the same rule that decides a
       * position is `sharp` and the same rule that judges the answer, so the drill can
       * never ask for a move it would not accept. A position with a choice ends the card,
       * which is right: there is nothing single to be asked for.
       */
      if (!more && isPass(verdict) && card.proposed.length === 0 && card.from !== 'exercise') {
        const forced = sequence.length < MAX_FORCED ? await forcingStep(played.fen, step.ply) : null
        if (forced) {
          walked = [...walk.slice(0, stepIndex + 1), forced]
          more = true
        }
      }

      if (more) {
        setSteps(walked)
        setStepIndex(stepIndex + 1)
        setInput('')
      } else {
        /*
         * **A move that went wrong keeps its place, and they answer it.** The board used
         * to go back to the position you were asked about, which is the one thing that
         * cannot show you what was wrong with what you played. So the tree opens on your
         * move with the mark on the square it landed on, and their best reply played —
         * which is usually the whole explanation.
         */
        if (tag && isFault(tag)) {
          const refutation = await analyzePosition(played.fen, ENGINE_DEPTH)
          const theirs = playMove(played.fen, sanFromUci(played.fen, refutation.bestMoveUci) ?? '')
          const grown = addLine(
            emptyTree(fen),
            [],
            theirs ? [played.san, theirs.san] : [played.san],
          )
          setTree(grown.tree)
          setPath(grown.path)
        }

        setAnswer(result)
        // correct only if every step of the line held, which is what makes the
        // follow-up a check rather than a postscript
        await finish(attempts.every(entry => isPass(entry.verdict)))
      }
    } catch {
      setError('The engine could not judge that move.')
      // the move is the answer, so there is no button left to press again:
      // give the board back instead, which is the only way to try once more
      setInput('')
    } finally {
      setChecking(false)
    }
  }

  /**
   * **A move you got wrong is a position you have not understood**, and being told the
   * engine's first move does not fix that: what you want is what happens after it, which
   * is the half the write-up usually has nothing to say about. So the solution is played
   * out on the board rather than named — your move, then their best reply and your answer
   * to it, as far down as you care to press.
   *
   * It is behind a press, and it reveals a ply at a time, for the review form's reasons:
   * the first press is usually the whole of it, and a line already on screen when the
   * card opens is the answer given away. Here it can only open *after* you have answered,
   * so what the press is protecting is the next card's worth of thinking rather than this
   * one's.
   *
   * A search per ply rather than one search's principal variation, which is the rule
   * every other number here is read under — the PV is what the engine happened to be
   * looking at when it stopped and gets vaguer the further down it runs.
   */
  async function walkSolution() {
    if (walking) return
    let at = fenAt(board, solutionPath)

    setWalking(true)
    setError(null)
    try {
      const found: string[] = []
      for (let step = 0; step < refutationStep(plyCount(solutionPath)); step++) {
        const evaluation = await analyzePosition(at, ENGINE_DEPTH)
        const move = playMove(at, sanFromUci(at, evaluation.bestMoveUci) ?? '')
        // a position with no legal move is the end of the line rather than an error
        if (!move) break

        found.push(move.san)
        at = move.fen
      }
      if (found.length > 0) {
        // into the same tree you are analysing on, so stepping back through the
        // engine's line and branching off it are the board's own controls
        const grown = addLine(board, solutionPath, found)
        setTree(grown.tree)
        setSolutionPath(grown.path)
        setPath(grown.path)
      }
    } catch {
      setError('The engine did not answer.')
    } finally {
      setWalking(false)
    }
  }

  /**
   * The next question, where the line forces one.
   *
   * Two searches: their best answer to the move you just played, and then whether the
   * position it leaves has one move holding or several. Only the second is a MultiPV
   * one, so it is about seven seconds — paid once, after a correct answer, on a card
   * that would otherwise have stopped.
   */
  async function forcingStep(after: string, ply: number): Promise<DrillStep | null> {
    const reply = await analyzePosition(after, ENGINE_DEPTH)
    const theirs = playMove(after, sanFromUci(after, reply.bestMoveUci) ?? '')
    if (!theirs) return null

    const next = await readLines(theirs.fen)
    const holds = holdingMoves(next.moves)
    const only = holds.length === 1 ? holds[0] : null
    if (!only) return null

    return {
      fen: theirs.fen,
      reply: theirs.san,
      expected: only,
      ply: ply + 2,
      highlight: [theirs.from, theirs.to],
    }
  }

  /** Recorded as an attempt, because not finding it is the thing worth tracking. */
  async function giveUp() {
    if (answer || checking) return
    setAnswer({ san: '', verdict: 'miss', cpAfter: null })
    await finish(false)
  }

  /** The line as it stands on the board, yours and theirs alternating. */
  const sofar = steps
    .slice(0, stepIndex)
    .flatMap((entry, index) => [sequence[index]?.san ?? entry.expected, steps[index + 1].reply ?? ''])
    .filter(Boolean)

  async function finish(correct: boolean) {
    const stat = recordAttempt(card.stat, correct, Date.now())
    onAnswered(stat, correct)
    try {
      // a game keys its record by ply, a guide by the exercise's own id
      if (card.from === 'exercise' && card.origin) {
        await saveExerciseDrill(userId, card.origin.guideId, card.origin.exerciseId, stat)
      } else {
        await saveDrillResult(userId, card.gameId, card.ply, stat)
      }
    } catch {
      // the attempt still counts on screen; it just will not survive a reload
      setError('Could not save that attempt.')
    }
  }

  const verdict = answer
    ? (card.from === 'exercise' ? EXERCISE_TEXT[answer.verdict] : null) ??
      VERDICT_TEXT[answer.verdict]
    : null

  /**
   * What you have written about this move, as it stands **now** rather than as the deal
   * found it — the write-up below can be edited from here, and a reveal still printing
   * the version the queue was built from would be arguing with the form above it.
   *
   * Display only. What the card *judged* you against is `card.proposed`, taken when the
   * deal was made, because a line added half way through a card must not change what the
   * move you already played was worth.
   */
  const entry = review?.mistakes.find(mistake => mistake.ply === card.ply) ?? null
  const writtenLines = entry ? playableMoves(betterMovesOf(entry)) : card.proposed

  return (
    <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="text-zinc-500">
          Position {position} of {total}
          {steps.length > 1 && (
            <span className="text-zinc-600">
              {' '}
              · your line, move {stepIndex + 1} of {steps.length}
            </span>
          )}
        </span>
        <span className="text-zinc-600">
          {card.stat
            ? `${card.stat.correct}/${card.stat.attempts} so far`
            : 'first time you have seen this'}
        </span>
      </div>

      {/*
        One column, board on top. It was a two-column grid with the board capped at
        22rem, which made the thing the screen exists for the smaller half of it and
        put the Answer button beside the position rather than under it.

        A board is square, so the width alone cannot be the rule: at the width of this
        card the board would be taller than the window and the button you press would
        be below the fold. The cap is what the *window* has left once the prompt and
        the controls have their room — about 28rem on a wide short desktop, and simply
        the full width on a phone, where the height is the dimension there is plenty of.
      */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 w-full max-w-[min(100%,calc(100dvh-22rem))] mx-auto">
          {/*
            **Once it is answered the board is an analysis board.** A card you got wrong
            is a position to understand, and the thing you do with one is push the pieces
            around it — try the move you nearly played, step back, see what they have.
            Until this it was a picture of the position with the answer written beside it.

            It is `MoveTreeBoard`, the board every line in this app is played on, so the
            branches, the move list, `◀` and `▶` and the rest arrive working — and the
            engine's own line is `addLine`d into the same tree rather than drawn over the
            top of it, which is what makes stepping back through the solution and
            branching off it the board's own controls rather than something built here.

            Nothing is stored. It is a study aid, like the review form's refutation walk,
            and losing it when you move on is right.
          */}
          {answer ? (
            <MoveTreeBoard
              tree={board}
              path={path}
              onPath={setPath}
              /*
                The mark stays on the move that earned it while you are anywhere down
                the line it opened — the refutation is played straight away, so pinning
                it to the move you are *standing* on would mean never seeing it at all.
                Off a different first move it goes, since it is not about that one.
              */
              badge={
                answer.mark && answer.square && sansAlong(board, path)[0] === answer.san
                  ? { square: answer.square, mark: answer.mark }
                  : null
              }
              onTree={(next, at) => {
                setTree(next)
                setPath(at)
              }}
              orientation={card.color}
            />
          ) : (
          <>
          {/*
            The board is the only way in, and the text field beside it is gone. The drill
            is the one screen whose whole point is reading a position, and asking for the
            answer in SAN asked you to look away from the position to give it — then to
            spell a move you had already decided on. There is nothing a typed move could
            say that pushing the piece cannot.

            Playing it commits it. There was an Answer button under here and the move
            merely filled it in; see the note on the effect that submits.
          */}
          <Board
            fen={proposed ? proposed.fen : fen}
            orientation={card.color}
            highlight={proposed ? [proposed.from, proposed.to] : step.highlight}
            onPlay={
              answer || proposed
                ? undefined
                : move => {
                    const san = sanFromUci(
                      fen,
                      `${move.from}${move.to}${move.promotion ?? ''}`,
                    )
                    if (san) {
                      setInput(san)
                      void submit(san)
                    }
                  }
            }
          />
          <p className="text-xs text-zinc-500 text-center">
            {proposed && !answer ? (
              <>
                <span className="font-mono text-zinc-300">{proposed.san}</span> — checking it
              </>
            ) : step.reply ? (
              <>
                They answered{' '}
                <span className="font-mono text-zinc-300">
                  {plyLabel(step.ply - 1, step.reply)}
                </span>{' '}
                — the move you wrote for them.
              </>
            ) : card.from === 'exercise' ? (
              <>
                {card.color === 'white' ? 'White' : 'Black'} to play — {card.origin?.title}
              </>
            ) : (
              <>
                You are {card.color === 'white' ? 'White' : 'Black'}, to play move{' '}
                {card.moveNumber}.
              </>
            )}
          </p>
          </>
          )}
        </div>

        <div className="flex flex-col gap-3 min-w-0">
          {!answer ? (
            <>
              <div>
                <h3 className="font-semibold text-sm">
                  {stepIndex === 0 ? 'Propose a continuation' : 'And then?'}
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {stepIndex === 0
                    ? 'Play it on the board — that is your answer. It does not have to be the engine’s best.'
                    : 'Your line runs on from here. Keep it going.'}
                </p>
              </div>

              {sofar.length > 0 && (
                <p className="text-sm">
                  <span className="text-xs uppercase tracking-wide text-zinc-500">So far</span>{' '}
                  <span className="font-mono text-zinc-300">{formatLine(card.ply, sofar)}</span>
                </p>
              )}

              <div className="flex items-center gap-3 text-xs">
                {checking && (
                  <span className="flex items-center gap-2 text-zinc-400">
                    <Spinner size="w-3 h-3" /> judging {played?.san}
                  </span>
                )}
                {!best && !error && (
                  <span className="flex items-center gap-2 text-zinc-600">
                    <Spinner size="w-3 h-3" /> reading the position
                  </span>
                )}
                <button
                  onClick={giveUp}
                  disabled={checking}
                  className="text-zinc-500 hover:text-zinc-200 transition-colors ml-auto disabled:opacity-40"
                >
                  I can&apos;t find it
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={`border rounded-lg px-3 py-2 text-sm ${verdict?.className}`}>
                {answer.san ? (
                  <>
                    <span className="font-mono">{answer.san}</span> — {verdict?.label}
                    {/*
                      Both ends or neither: "where it left you" says nothing without
                      where it started, and a move judged against your own writing has
                      no measurement of its own to show.
                    */}
                    {best && answer.cpAfter !== null && (
                      <>
                        {' '}
                        <span className="font-mono text-xs opacity-80">
                          {formatEval(best.cp, card.color)} →{' '}
                          {formatEval(answer.cpAfter, card.color)}
                        </span>
                      </>
                    )}
                  </>
                ) : (
                  'Nothing attempted — here is what was there.'
                )}
              </div>

              <div className="flex flex-col gap-2 text-sm">
                {/*
                  An exercise has no move you played and no post-mortem of one — what it
                  has is the write-up you made of the answer, which is withheld until now
                  for the same reason everything else is: it IS the answer.
                */}
                {card.from === 'exercise' && card.origin && (
                  <>
                    {card.origin.comments.length > 0 && (
                      <div className="flex flex-col gap-1">
                        <span className="text-xs uppercase tracking-wide text-zinc-500">
                          What you wrote
                        </span>
                        {card.origin.comments.map((note, index) => (
                          <p key={index} className="text-sm">
                            <span className="font-mono text-emerald-400">{note.san}</span>{' '}
                            <span className="text-zinc-400">{note.text}</span>
                          </p>
                        ))}
                      </div>
                    )}

                    {card.origin.notes.trim() && (
                      <p className="text-sm text-zinc-400">
                        <span className="text-zinc-600">Notes:</span> {card.origin.notes}
                      </p>
                    )}
                  </>
                )}

                {sequence.length > 1 && (
                  <p className="text-sm">
                    <span className="text-xs uppercase tracking-wide text-zinc-500">
                      You gave
                    </span>{' '}
                    <span className="font-mono text-zinc-300">
                      {formatLine(card.ply, [...sofar, answer.san].filter(Boolean))}
                    </span>
                  </p>
                )}

                {card.from !== 'exercise' && (
                <p className="text-zinc-400">
                  You played{' '}
                  <span className="font-mono text-zinc-200">
                    {plyLabel(card.ply, card.played)}
                  </span>
                  {card.playedTag && isFault(card.playedTag) && (
                    <span className={`${markColor(card.playedTag)} font-mono`}>
                      {' '}
                      {card.playedTag}
                    </span>
                  )}
                  .
                </p>
                )}

                {writtenLines.length > 0 ? (
                  <div className="flex flex-col gap-1">
                    <span className="text-xs uppercase tracking-wide text-zinc-500">
                      {card.from === 'exercise' ? 'Your solution' : 'What you found in review'}
                    </span>
                    {writtenLines.map((move, index) => (
                      <p key={index} className="text-sm">
                        <span className="font-mono text-emerald-400">
                          {formatLine(card.ply, move.line)}
                        </span>
                        {move.why && <span className="text-zinc-400"> — {move.why}</span>}
                      </p>
                    ))}
                  </div>
                ) : (
                  best?.san && (
                    <p className="text-sm">
                      <span className="text-xs uppercase tracking-wide text-zinc-500">
                        Engine
                      </span>{' '}
                      <span className="font-mono text-emerald-400">{best.san}</span>
                    </p>
                  )
                )}

                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-xs uppercase tracking-wide text-zinc-500">
                    The line
                  </span>
                  {solution.length > 0 && (
                    <span className="font-mono text-sm text-emerald-400">
                      {formatLine(step.ply, solution)}
                    </span>
                  )}
                  <button
                    onClick={walkSolution}
                    disabled={walking}
                    className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors underline decoration-zinc-700 disabled:opacity-40"
                  >
                    {walking
                      ? 'reading…'
                      : solution.length === 0
                        ? 'show solution'
                        : 'and then?'}
                  </button>
                  {solution.length > 0 && !walking && path.length > 0 && (
                    <button
                      onClick={() => setPath([])}
                      className="text-xs text-zinc-600 hover:text-zinc-300 transition-colors"
                    >
                      back to the position
                    </button>
                  )}
                </div>

                {/*
                  The write-up, shown and edited in one place.
                  
                  It is here rather than above the fold because it IS the answer: what
                  you were going for, why it went wrong and what you would play instead
                  are the three things a drill exists to withhold. Writing it is offered
                  at the one moment the position is still in front of you — which is the
                  moment the review form has always had to reconstruct days later.
                */}
                {card.from !== 'exercise' && onReviewed && (
                  <DrillReview
                    userId={userId}
                    gameId={card.gameId}
                    ply={card.ply}
                    san={card.played}
                    moveNumber={card.moveNumber}
                    fen={card.fen}
                    cpBefore={card.cpBefore}
                    cpAfter={card.cpAfter}
                    review={review ?? null}
                    tagGroups={tagGroups ?? []}
                    patternTags={patternTags ?? []}
                    suggested={answer.san || undefined}
                    onChange={onReviewed}
                  />
                )}
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <button
                  onClick={onNext}
                  autoFocus
                  className="px-4 py-2 text-sm font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors"
                >
                  Next position
                </button>
                {card.from === 'exercise' && card.origin ? (
                  <>
                    <Link
                      href={withFrom(`/guides/${card.origin.guideId}`, here)}
                      className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
                    >
                      Open the sheet
                    </Link>
                    <span className="text-xs text-zinc-600">{card.origin.guideName}</span>
                  </>
                ) : (
                  <>
                    <Link
                      href={withFrom(`/games/${card.gameId}`, here)}
                      className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
                    >
                      Open the game
                    </Link>
                    <span className="text-xs text-zinc-600">
                      vs {card.opponent} · {new Date(card.playedAt).toLocaleDateString()}
                    </span>
                  </>
                )}
              </div>
            </>
          )}

          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
      </div>
    </section>
  )
}
