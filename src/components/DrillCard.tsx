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
  mainLineFrom,
  nodeAt,
  plyCount,
  sansAlong,
  type MoveTree,
  type Path,
} from '@/lib/movetree'
import { withFrom } from '@/lib/nav'
import { Spinner } from '@/components/PageShell'
import { formatLine, playMove, plyLabel, sanFromUci } from '@/lib/board'
import { ENGINE_DEPTH, classifyMove } from '@/lib/analysis'
import { analyzePosition, bestOf, search, type Search } from '@/lib/engine'
import {
  firstMoveOf,
  formatEval,
  isFault,
  markColor,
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
import TagLinks from '@/components/TagLinks'
import type { TagGroup } from '@/lib/tags'
import type { DrillStat, GameReview, StoredAnalysis } from '@/types/chess'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import Panel from '@/components/Section'
import Icon from '@/components/ui/Icon'
import { LINK } from '@/components/ui'
import { formatDate } from '@/lib/days'

/** Focus without the scroll: a phone would be pulled off the board that shows their reply. */
function focusFirst(bar: HTMLElement | null) {
  bar?.querySelector('button')?.focus({ preventScroll: true })
}

type Tone = 'good' | 'ok' | 'bad' | 'none'

const TONE: Record<Tone, { text: string; box: string }> = {
  good: { text: 'text-win', box: 'bg-fill-win-soft' },
  ok: { text: 'text-win', box: 'bg-fill-win-soft' },
  bad: { text: 'text-loss', box: 'bg-fill-loss-soft' },
  none: { text: 'text-ink-2', box: 'bg-raised' },
}

/**
 * What one move you played was, said by **where the question came from**.
 *
 * A step is one of three things: a move from your review's line, a move from an
 * exercise's solution, or a move the engine forced after a correct answer on a position
 * you never wrote anything about. One sentence for all three called the third "the move
 * you found in review", on cards that had no review at all.
 *
 * Short, because it is a tag beside the move rather than a sentence about it. An
 * exercise has no `holds` — `judgeExercise` never returns it — and a miss there is "not
 * the idea", which on a winning position is usually a move that gives nothing away.
 */
function stepText(verdict: DrillVerdict, card: DrillCard, step: DrillStep): { label: string; tone: Tone } {
  const exercise = card.from === 'exercise'
  switch (verdict) {
    case 'yours':
      return {
        label: exercise ? 'your solution' : step.forced ? 'the only good move' : 'your review line',
        tone: 'good',
      }
    case 'engine':
      return { label: "engine's choice", tone: 'good' }
    case 'holds':
      return { label: 'good move', tone: 'ok' }
    case 'miss':
      return { label: exercise ? 'not the idea' : 'gives it away', tone: 'bad' }
  }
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
  /**
   * The engine's first choice in the position this move was played in. Kept per move,
   * because the reading in force once the card is answered is the *last* step's — and
   * printing that as "the engine's move" put 14. O-O-O against a question about move 13.
   */
  best?: string | null
  /** What best play was worth there, which is what the move is read against. */
  cpBest?: number | null
  /** Every candidate that was a good move there, for the answer to list. */
  good?: Candidate[]
  /** Their best answer to a move that went wrong. */
  reply?: string
}

type Candidate = Reading['moves'][number]

/** The moves the drill would have accepted, best first. */
function goodMoves(moves: Candidate[]): Candidate[] {
  const holds = holdingMoves(moves)
  return moves.filter(move => move.san !== null && holds.includes(move.san))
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
 * the prefetch lands still has to be judged, and `search` is cached by FEN and
 * line count — so asking twice costs one search.
 */
async function readLines(
  fen: string,
  lines = search(fen, ENGINE_DEPTH, DRILL_LINES),
): Promise<Reading> {
  const candidates = await lines.promise
  return {
    fen,
    moves: candidates.moves.map(move => ({ san: sanFromUci(fen, move.uci), cp: move.cp })),
  }
}

/** The first step of any card: the position the game was actually in. */
/**
 * What was played on the card from its first position: your moves, with their replies
 * between them. Step `i` holds the reply that led to it, so step 0 has none.
 */
function lineOf(steps: DrillStep[], played: { san: string }[]): string[] {
  return played
    .flatMap((entry, index) => (index === 0 ? [entry.san] : [steps[index]?.reply ?? '', entry.san]))
    .filter(Boolean)
}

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
  aside,
  review,
  tagGroups,
  patternTags,
  onAnswered,
  onReviewed,
  analysis,
  playFromHere,
  counted = false,
  onNext,
}: {
  userId: string
  card: DrillCard
  /** Shown beside the board until the card is answered. */
  aside?: React.ReactNode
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
  /** The game's analysis, so the write-up can offer its other marked moves as repeats. */
  analysis?: StoredAnalysis
  /**
   * The button that plays this position against Maia. Told whether the answer is on
   * screen, since what the position was worth is part of it.
   */
  playFromHere?: (answerShown: boolean) => React.ReactNode
  /** Already answered this round, so coming back to it is practice and is not recorded. */
  counted?: boolean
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
  /** Where your last move sits in that tree, which is where its mark belongs. */
  const [answerPath, setAnswerPath] = useState<Path>([])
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
  /**
   * **A miss asks before it tells.** Getting it wrong used to put the whole answer on
   * screen at once, which spends the position: there is no second look at it once the
   * engine's move is printed under the board. So a miss shows what went wrong and asks —
   * show the answer, or try again — and the answer opens only on the press.
   */
  const [revealed, setRevealed] = useState(false)
  /**
   * A second go at a card already counted. The first attempt is the honest one and it
   * is on the record; a retry is practice, so neither a find nor a second miss is saved.
   */
  const [retry, setRetry] = useState(counted)
  /** A line double-clicked in the move list, for the write-up to ask about. */
  const [asked, setAsked] = useState<string[] | null>(null)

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
    // called off with the card, or flicking past ten of them queues ten searches ahead
    // of the one you stop on
    const lines = search(fen, ENGINE_DEPTH, DRILL_LINES)

    async function preload() {
      const read = await readLines(fen, lines)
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
      lines.cancel()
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
  /** The position the card opened on: the root of the analysis board and of the engine's line. */
  const base = useMemo(() => emptyTree(card.fen), [card.fen])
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
        best: best?.san ?? null,
        cpBest: best?.cp ?? null,
        good: read ? goodMoves(read.moves) : undefined,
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
        /*
         * The tree is rooted at the position the card **started** on, with everything you
         * played in it, so the engine's line below is walked from the first move rather
         * than from wherever a forcing line happened to end — and "back to the position"
         * means the position you were asked about.
         */
        const yours = lineOf(walked, attempts)
        const mine = addLine(base, [], yours)
        let grown = mine
        if (tag && isFault(tag)) {
          const refutation = await analyzePosition(played.fen, ENGINE_DEPTH)
          const theirs = playMove(played.fen, sanFromUci(played.fen, refutation.bestMoveUci) ?? '')
          if (theirs) {
            grown = addLine(mine.tree, mine.path, [theirs.san])
            result.reply = theirs.san
          }
        }
        setTree(grown.tree)
        setPath(grown.path)
        setAnswerPath(mine.path)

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
      forced: true,
    }
  }

  /** Recorded as an attempt, because not finding it is the thing worth tracking. */
  async function giveUp() {
    if (answer || checking) return
    // whatever you got through stays on the board, up to their move you stopped at
    const sofar = [...lineOf(steps, sequence), ...(stepIndex > 0 && step.reply ? [step.reply] : [])]
    if (sofar.length > 0) {
      const grown = addLine(base, [], sofar)
      setTree(grown.tree)
      setPath(grown.path)
    }
    setAnswer({ san: '', verdict: 'miss', cpAfter: null, best: best?.san ?? null })
    await finish(false)
  }

  /** The line as it stands on the board, yours and theirs alternating. */
  const sofar = steps
    .slice(0, stepIndex)
    .flatMap((entry, index) => [sequence[index]?.san ?? entry.expected, steps[index + 1].reply ?? ''])
    .filter(Boolean)

  /** Back to the position you were asked about, for a go that is not recorded. */
  function tryAgain() {
    setAnswer(null)
    setSequence([])
    setSteps([openingStep(card)])
    setStepIndex(0)
    setTree(null)
    setPath([])
    setAnswerPath([])
    setSolutionPath([])
    setInput('')
    setError(null)
    setRevealed(false)
    setRetry(true)
  }

  async function finish(correct: boolean) {
    if (retry) return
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

  /**
   * The whole attempt in one line, which is what the banner says — the moves themselves
   * are listed under it, each with its own verdict, rather than the last one standing in
   * for the lot.
   */
  const gaveUp = answer !== null && !answer.san
  const missAt = sequence.findIndex(entry => !isPass(entry.verdict))
  const last = sequence[sequence.length - 1]
  const them = card.color === 'white' ? 'Black' : 'White'
  const outcome: { title: string; detail: string; tone: Tone } | null = !answer
    ? null
    : gaveUp
      ? {
          title: sequence.length > 0 ? 'You stopped part of the way' : 'You did not play a move',
          detail:
            sequence.length > 0
              ? `You found ${sequence.length} ${sequence.length === 1 ? 'move' : 'moves'} of the line.`
              : 'Here is what was there.',
          tone: 'none',
        }
      : missAt >= 0
        ? {
            title: `${plyLabel(steps[missAt].ply, last.san)} ${
              card.from === 'exercise'
                ? 'is not the idea'
                : last.mark === '??'
                  ? 'is a blunder'
                  : last.mark === '?!'
                    ? 'is an inaccuracy'
                    : 'is a mistake'
            }`,
            detail: [
              missAt > 0 && `${missAt} of ${sequence.length} moves were good.`,
              last.reply && `${them} answers ${plyLabel(steps[missAt].ply + 1, last.reply)}.`,
              card.from !== 'exercise' &&
                missAt === 0 &&
                last.san === card.played &&
                'It is the move you played in the game.',
            ]
              .filter(Boolean)
              .join(' '),
            tone: 'bad',
          }
        : {
            title:
              sequence.length > 1
                ? `All ${sequence.length} moves were good`
                : `${plyLabel(card.ply, last.san)} is ${
                    last.verdict === 'holds'
                      ? 'a good move'
                      : last.verdict === 'engine'
                        ? 'the engine’s first choice'
                        : card.from === 'exercise'
                          ? 'your solution'
                          : 'the move you wrote down'
                  }`,
            detail:
              sequence.length === 1 && last.verdict === 'holds'
                ? 'It is not the move on file, but it gives nothing away.'
                : '',
            tone: 'good',
          }
  /** A miss keeps the answer back until it is asked for; anything else shows it. */
  const held = outcome?.tone === 'bad' && !revealed
  /** An exercise came off a sheet, so there is no game's review to write into. */
  const canReview = card.from !== 'exercise' && onReviewed

  /** The engine's first choice where the card started, for the comparison below. */
  const startBest = sequence[0]?.best ?? answer?.best ?? null
  const good = sequence[0]?.good ?? (stepIndex === 0 && reads ? goodMoves(reads.moves) : [])

  const buttons = held ? (
    <>
      <Button onClick={tryAgain} title="Back to the position. This go is not counted, right or wrong.">
        Try again
      </Button>
      <Button kind="default" onClick={() => setRevealed(true)}>
        Show answer
      </Button>
    </>
  ) : (
    <>
      <Button onClick={onNext}>Next position</Button>
      {(gaveUp || missAt >= 0) && (
        <Button kind="default" onClick={tryAgain} title="Back to the position. This go is not counted, right or wrong.">
          Try again
        </Button>
      )}
    </>
  )

  const source =
    card.from === 'exercise' && card.origin
      ? { href: `/guides/${card.origin.guideId}`, label: 'Open the sheet', from: card.origin.guideName }
      : {
          href: `/games/${card.gameId}`,
          label: 'Open the game',
          from: `${card.opponent}, ${formatDate(card.playedAt)}`,
        }

  return (
    <div className="group/card grid gap-4 nav:gap-6 grid-cols-1 nav:grid-cols-2 items-start">
      {/* a board is square, so on a short window its width is capped by the height left */}
      <div className="min-w-0 w-full nav:max-w-[max(20rem,calc(100dvh-13rem))]">
        {answer ? (
          /* Answered, it is an analysis board. Nothing played on it is stored. */
          <MoveTreeBoard
            tree={board}
            path={path}
            onPath={setPath}
            /*
              The mark stays on the move that earned it while you are anywhere down the
              line it opened, because the refutation is played straight away.
            */
            badge={
              answer.mark &&
              answer.square &&
              answerPath.length > 0 &&
              answerPath.every((id, index) => path[index] === id)
                ? { square: answer.square, mark: answer.mark }
                : null
            }
            onTree={(next, at) => {
              setTree(next)
              setPath(at)
            }}
            orientation={card.color}
            // only once the answer is shown: the write-up it goes into is not there before
            onOpen={
              canReview && !held
                ? at => {
                    const node = nodeAt(board, at)
                    if (!node) return
                    const rest = mainLineFrom(node).slice(1).map(next => next.san)
                    setAsked([...sansAlong(board, at), ...rest])
                  }
                : undefined
            }
          />
        ) : (
          <Board
            fen={proposed ? proposed.fen : fen}
            orientation={card.color}
            highlight={proposed ? [proposed.from, proposed.to] : step.highlight}
            onPlay={
              proposed
                ? undefined
                : move => {
                    const san = sanFromUci(fen, `${move.from}${move.to}${move.promotion ?? ''}`)
                    if (san) {
                      setInput(san)
                      void submit(san)
                    }
                  }
            }
          />
        )}
      </div>

      <div className="flex flex-col gap-4 min-w-0">
        {!answer || !outcome ? (
          <>
            <Panel flush>
              <div className="p-4 nav:p-5 flex flex-col gap-4">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
                  <ColorDot color={card.color} size="w-3 h-3" />
                  {stepIndex > 0 ? 'And then?' : card.color === 'white' ? 'White to play' : 'Black to play'}
                </h2>
                <p>
                  {stepIndex > 0 && step.reply ? (
                    <>
                      {them} {step.forced ? 'answers best with' : 'plays the reply you wrote,'}{' '}
                      <span className="font-medium text-ink">{plyLabel(step.ply - 1, step.reply)}</span>.{' '}
                      {step.forced ? 'There is only one good move now.' : 'Your line runs on from here.'}
                    </>
                  ) : card.from === 'exercise' ? (
                    <>{card.origin?.title}. Play the solution on the board.</>
                  ) : (
                    <>Move {card.moveNumber}. Play your move on the board. Any good move counts.</>
                  )}
                </p>
                {sofar.length > 0 && <p className="text-sm">So far: {formatLine(card.ply, sofar)}</p>}
                {(checking || (!best && !error)) && (
                  <p role="status" className="flex items-center gap-2 text-sm text-ink-3">
                    <Spinner size="w-3 h-3" />
                    {checking ? `Checking ${proposed?.san ?? 'your move'}` : 'Reading the position'}
                  </p>
                )}
                {error && <p className="text-sm text-loss">{error}</p>}
                <div className="flex items-center gap-2 flex-wrap">
                  {playFromHere?.(false)}
                  <Button kind="quiet" onClick={giveUp} disabled={checking}>
                    I can&apos;t find it
                  </Button>
                </div>
              </div>
              <p className="border-t border-line px-4 nav:px-5 py-3 text-sm text-ink-3">
                {counted
                  ? 'You have answered this one already, so this go is not counted.'
                  : !card.stat
                    ? 'You have not seen this one before.'
                    : `You have tried this ${card.stat.attempts === 1 ? 'once' : `${card.stat.attempts} times`} and got it right ${
                        card.stat.correct === 0
                          ? 'never'
                          : card.stat.correct === 1
                            ? 'once'
                            : `${card.stat.correct} times`
                      }.`}
              </p>
            </Panel>
            {aside}
          </>
        ) : (
          <>
            <Panel flush>
              <div
                role="status"
                className={`flex items-center gap-3 px-4 nav:px-5 py-3.5 text-sm text-ink-2 ${TONE[outcome.tone].box}`}
              >
                <Icon
                  name={outcome.tone === 'bad' ? 'close' : outcome.tone === 'none' ? 'info' : 'check'}
                  size="w-[18px] h-[18px]"
                  className={`shrink-0 ${TONE[outcome.tone].text}`}
                />
                <div className="min-w-0">
                  <div className="text-md font-semibold text-ink">{outcome.title}</div>
                  {outcome.detail && <div>{outcome.detail}</div>}
                </div>
                {answer.cpAfter !== null && (
                  <span className="ml-auto whitespace-nowrap">
                    {answer.cpBest != null && `${formatEval(answer.cpBest, card.color)} to `}
                    {formatEval(answer.cpAfter, card.color)}
                  </span>
                )}
              </div>

              {/* a line of several moves, each with its own verdict and their reply between them */}
              {(sequence.length > 1 || (gaveUp && sequence.length > 0)) && (
                <ol className="flex flex-col gap-1 border-b border-line px-4 nav:px-5 py-3 text-sm">
                  {sequence.map((entry, index) => {
                    const at = steps[index]
                    const said = stepText(entry.verdict, card, at)
                    return (
                      <li key={index} className="flex flex-col gap-1">
                        {index > 0 && at.reply && (
                          <span className="pl-4 text-ink-3">
                            {plyLabel(at.ply - 1, at.reply)}, {at.forced ? 'their best reply' : 'the reply you wrote'}
                          </span>
                        )}
                        <span className="flex items-baseline gap-2">
                          <span className="font-semibold text-ink">{plyLabel(at.ply, entry.san)}</span>
                          {entry.mark && isFault(entry.mark) && (
                            <span className={markColor(entry.mark)}>{entry.mark}</span>
                          )}
                          <span className={TONE[said.tone].text}>{said.label}</span>
                          {entry.cpAfter !== null && (
                            <span className="ml-auto text-engine">{formatEval(entry.cpAfter, card.color)}</span>
                          )}
                        </span>
                      </li>
                    )
                  })}
                  {gaveUp && (
                    <li className="text-ink-3">
                      {stepIndex > 0 && step.reply
                        ? `You stopped after ${plyLabel(step.ply - 1, step.reply)}`
                        : 'You stopped here'}
                    </li>
                  )}
                </ol>
              )}

              {!held && (
                <div className="p-4 nav:p-5 flex flex-col gap-4">
                  {card.from === 'exercise' && card.proposed.length > 0 && (
                    <div className="flex flex-col gap-1">
                      <h3 className="text-sm text-ink-3">Your solution</h3>
                      {card.proposed.map((move, index) => (
                        <p key={index}>
                          <span className="font-semibold text-ink">{formatLine(card.ply, move.line)}</span>
                          {move.why && <span className="block text-sm">{move.why}</span>}
                        </p>
                      ))}
                    </div>
                  )}

                  {(good.length > 0 || startBest) && (
                    <div className="flex flex-col gap-2">
                      <h3 className="text-sm text-ink-3">{good.length === 1 ? 'The good move' : 'Good moves'}</h3>
                      {(good.length > 0 ? good : [{ san: startBest, cp: null }]).map((move, index) => (
                        <div key={move.san} className="flex items-baseline justify-between gap-3">
                          <span className="font-semibold text-ink">{plyLabel(card.ply, move.san ?? '')}</span>
                          <span className="text-sm text-engine">
                            {[
                              move.cp !== null && formatEval(move.cp, card.color),
                              index === 0 && 'engine’s first choice',
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {card.from !== 'exercise' && last?.san !== card.played && (
                    <p className="text-sm">
                      In the game you played{' '}
                      <span className="font-medium text-ink">{plyLabel(card.ply, card.played)}</span>
                      {card.playedTag && isFault(card.playedTag) && (
                        <span className={markColor(card.playedTag)}> {card.playedTag}</span>
                      )}
                      .
                    </p>
                  )}

                  {solution.length > 0 && (
                    <p className="text-sm">
                      <span className="text-ink-3">Best line</span>{' '}
                      <span className="text-ink">{formatLine(card.ply, solution)}</span>
                    </p>
                  )}
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button kind="default" onClick={walkSolution} busy={walking} busyLabel="Reading…">
                      {solution.length === 0 ? 'Step through the line' : 'Next moves'}
                    </Button>
                    {solution.length > 0 && !walking && path.length > 0 && (
                      <Button kind="quiet" onClick={() => setPath([])}>
                        Back to the position
                      </Button>
                    )}
                    {playFromHere?.(true)}
                  </div>

                  {/* withheld until now, because the write-up is the answer */}
                  {card.from === 'exercise' && card.origin && (
                    <>
                      {card.origin.comments.length > 0 && (
                        <div className="flex flex-col gap-1">
                          <h3 className="text-sm text-ink-3">What you wrote</h3>
                          {card.origin.comments.map((note, index) => (
                            <p key={index}>
                              <span className="font-semibold text-ink">{note.san}</span> {note.text}
                            </p>
                          ))}
                        </div>
                      )}
                      {card.origin.notes.trim() && (
                        <div className="flex flex-col gap-1">
                          <h3 className="text-sm text-ink-3">Notes</h3>
                          <p>{card.origin.notes}</p>
                        </div>
                      )}
                      <TagLinks tags={card.tags} groups={tagGroups ?? []} />
                      <p className="text-sm text-ink-3">
                        {source.from}.{' '}
                        <Link href={withFrom(source.href, here)} className={LINK}>
                          {source.label}
                        </Link>
                      </p>
                    </>
                  )}
                </div>
              )}
              {error && <p className="px-4 nav:px-5 pb-4 text-sm text-loss">{error}</p>}

              <div
                key={held ? 'held' : 'shown'}
                ref={focusFirst}
                className="max-nav:hidden flex items-center gap-2 border-t border-line px-5 py-3.5"
              >
                {buttons}
                {(held || retry) && (
                  <span className="ml-auto text-sm text-ink-3">
                    {held ? 'A second try is not counted' : 'This try was not counted'}
                  </span>
                )}
              </div>
            </Panel>

            {canReview && !held && (
              <Panel
                title="Write it up"
                actions={
                  <Link href={withFrom(source.href, here)} className={LINK} title={source.from}>
                    {source.label}
                  </Link>
                }
              >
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
                  color={card.color}
                  analysis={analysis}
                  asked={asked}
                  onAsked={setAsked}
                  onChange={onReviewed}
                />
              </Panel>
            )}
          </>
        )}
      </div>

      {/*
        On a phone the verdict and what to press next stay at the foot of the screen, since
        the board fills it. Out here so they are pinned from the moment the card is on
        screen; not while the write-up is open, where the keyboard has taken half of it.
      */}
      {answer && outcome && (
        <div
          key={held ? 'held-bar' : 'shown-bar'}
          ref={focusFirst}
          className="nav:hidden group-has-[textarea]/card:static sticky bottom-0 z-20 -mx-4 px-4 py-3 border-t border-line bg-surface flex flex-col gap-2"
        >
          <p className="text-sm truncate">
            <span className={`font-semibold ${TONE[outcome.tone].text}`}>{outcome.title}</span> {outcome.detail}
          </p>
          <div className="flex gap-2 *:flex-1">{buttons}</div>
        </div>
      )}
    </div>
  )
}
