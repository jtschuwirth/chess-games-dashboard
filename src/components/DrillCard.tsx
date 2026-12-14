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
import StepIcon from '@/components/StepIcon'

/** Focus without the scroll: a phone would be pulled off the board that shows their reply. */
function focusFirst(bar: HTMLElement | null) {
  bar?.querySelector('button')?.focus({ preventScroll: true })
}

type Tone = 'good' | 'ok' | 'bad' | 'none'

const TONE: Record<Tone, { text: string; box: string; dot: string }> = {
  good: { text: 'text-emerald-400', box: 'border-emerald-500/30 bg-emerald-500/5', dot: 'bg-emerald-400' },
  ok: { text: 'text-sky-300', box: 'border-sky-500/30 bg-sky-500/5', dot: 'bg-sky-300' },
  bad: { text: 'text-red-400', box: 'border-red-500/30 bg-red-500/5', dot: 'bg-red-400' },
  none: { text: 'text-zinc-300', box: 'border-zinc-700 bg-zinc-800/40', dot: 'bg-zinc-500' },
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

const LABEL = 'text-[11px] uppercase tracking-wide text-zinc-500'
const BUTTON =
  'px-2.5 py-1 text-xs rounded-md border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 hover:border-zinc-600 transition-colors disabled:opacity-40 disabled:cursor-default'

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
}

/**
 * How far a forcing line may be asked for past the move itself.
 *
 * A cap rather than a rule about the position: the chain only continues while every
 * reply is forced and only one move holds, so in practice it stops of its own accord —
 * but a drill that could ask fifteen questions off one card is a drill nobody finishes.
 */
const MAX_FORCED = 3

/** The arrows that walk the deal without answering anything. */
const FLICK =
  'w-7 h-7 max-sm:w-11 max-sm:h-11 rounded-md border border-zinc-800 text-zinc-300 hover:border-zinc-600 transition-colors disabled:opacity-30 disabled:hover:border-zinc-800'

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
  position,
  total,
  review,
  tagGroups,
  patternTags,
  onAnswered,
  onReviewed,
  analysis,
  playFromHere,
  counted = false,
  onPrevious,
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
  /** The game's analysis, so the write-up can offer its other marked moves as repeats. */
  analysis?: StoredAnalysis
  /**
   * The button that plays this position against Maia. Told whether the answer is on
   * screen, since what the position was worth is part of it.
   */
  playFromHere?: (answerShown: boolean) => React.ReactNode
  /** Already answered this round, so coming back to it is practice and is not recorded. */
  counted?: boolean
  onPrevious: () => void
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
          if (theirs) grown = addLine(mine.tree, mine.path, [theirs.san])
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
  const outcome: { title: string; detail: string; tone: Tone } | null = !answer
    ? null
    : gaveUp
      ? {
          title: sequence.length > 0 ? 'Stopped partway' : 'No move played',
          detail:
            sequence.length > 0
              ? `${sequence.length} ${sequence.length === 1 ? 'move' : 'moves'} found, then gave up.`
              : 'Here is what was there.',
          tone: 'none',
        }
      : missAt >= 0
        ? {
            title: missAt === 0 ? 'Missed' : 'Lost the thread',
            detail:
              missAt === 0
                ? 'The first move gives something away.'
                : `${missAt} of ${sequence.length} moves were good, then it slipped.`,
            tone: 'bad',
          }
        : {
            title: sequence.some(entry => entry.verdict === 'holds') ? 'Good move' : 'Solved',
            detail:
              sequence.length > 1
                ? `All ${sequence.length} moves were good.`
                : sequence[0]?.verdict === 'holds'
                  ? 'Not the move on file, but it gives nothing away.'
                  : 'Found it.',
            tone: sequence.some(entry => entry.verdict === 'holds') ? 'ok' : 'good',
          }
  /** A miss keeps the answer back until it is asked for; anything else shows it. */
  const held = outcome?.tone === 'bad' && !revealed
  /** An exercise came off a sheet, so there is no game's review to write into. */
  const canReview = card.from !== 'exercise' && onReviewed

  /** The engine's first choice where the card started, for the comparison below. */
  const startBest = sequence[0]?.best ?? answer?.best ?? null

  return (
    /* edge to edge on a phone, where every pixel of padding comes off the board */
    <section className="group/card bg-zinc-900 border-zinc-800 -mx-4 border-y px-2 pt-3 sm:mx-0 sm:border sm:rounded-xl sm:p-5 flex flex-col gap-3 sm:gap-4">
      <div className="flex items-center justify-between gap-3 text-xs px-2 sm:px-0">
        <span className="text-zinc-500 tabular-nums">
          {/* before the count, so they stay under the cursor as its digits change */}
          <span className="inline-flex gap-1 mr-2 align-middle">
            <button
              type="button"
              onClick={onPrevious}
              disabled={position === 1}
              title="Previous position"
              aria-label="Previous position"
              className={FLICK}
            >
              <StepIcon name="back" />
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={position === total}
              title="Next position"
              aria-label="Next position"
              className={FLICK}
            >
              <StepIcon name="forward" />
            </button>
          </span>
          Position {position} of {total}
          {steps.length > 1 && (
            <span className="text-zinc-600">
              {' '}
              {steps.some(entry => entry.forced)
                ? ` · forcing line, move ${stepIndex + 1}`
                : ` · your line, move ${stepIndex + 1} of ${steps.length}`}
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
        A phone on its side has neither, so there is a floor: the cap alone came to 23px.
      */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 w-full sm:max-w-[max(18rem,min(100%,calc(100dvh-22rem)))] mx-auto">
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

            Nothing is stored. It is a study aid, and losing it when you move on is right.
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
              /*
                The whole line the move is on, down to its end. Only once the answer is
                shown, because the write-up it goes into is not on screen before that.
              */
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
                — {step.forced ? 'their best reply.' : 'the move you wrote for them.'}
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

        <div className={`flex flex-col gap-3 min-w-0 px-2 sm:px-0 ${answer ? '' : 'pb-3 sm:pb-0'}`}>
          {!answer ? (
            <>
              <div>
                <h3 className="font-semibold text-sm">
                  {stepIndex === 0 ? 'Propose a continuation' : 'And then?'}
                </h3>
                <p className={`text-xs text-zinc-500 mt-0.5 ${stepIndex === 0 ? 'max-sm:hidden' : ''}`}>
                  {stepIndex === 0
                    ? 'Play it on the board — that is your answer. It does not have to be the engine’s best.'
                    : step.forced
                      ? 'There is only one good move here. Find it.'
                      : 'Your line runs on from here. Keep it going.'}
                </p>
              </div>

              {sofar.length > 0 && (
                <p className="text-sm">
                  <span className="text-xs uppercase tracking-wide text-zinc-500">So far</span>{' '}
                  <span className="font-mono text-zinc-300">{formatLine(card.ply, sofar)}</span>
                </p>
              )}

              <div className="flex items-center flex-wrap gap-3 text-xs">
                {playFromHere?.(false)}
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
                  className="max-sm:h-11 max-sm:px-4 max-sm:rounded-lg max-sm:border max-sm:border-zinc-700 max-sm:text-sm text-zinc-400 sm:text-zinc-500 hover:text-zinc-200 transition-colors ml-auto disabled:opacity-40"
                >
                  I can&apos;t find it
                </button>
              </div>
            </>
          ) : (
            <>
              {outcome && (
                <div className={`border rounded-lg ${TONE[outcome.tone].box}`}>
                  <div className="flex items-baseline justify-between gap-3 px-3 pt-2.5 pb-2">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span className={`font-semibold text-sm ${TONE[outcome.tone].text}`}>
                        {outcome.title}
                      </span>
                      <span className="text-xs text-zinc-400 truncate">{outcome.detail}</span>
                      {retry && (
                        <span className="text-xs text-zinc-600 shrink-0" title="The first attempt is the one on the record">
                          · not counted
                        </span>
                      )}
                    </div>
                  </div>

                  {/*
                    Every move you played, each with its own verdict and their reply between
                    them. The banner used to carry the last move only, so a three-move line
                    read as a one-move answer with the rest bolted on underneath.
                  */}
                  {(sequence.length > 0 || gaveUp) && (
                    <ol className="flex flex-col border-t border-zinc-800/80 px-3 py-2 gap-1">
                      {sequence.map((entry, index) => {
                        const at = steps[index]
                        const said = stepText(entry.verdict, card, at)
                        return (
                          <li key={index} className="flex flex-col gap-1">
                            {index > 0 && at.reply && (
                              <div className="flex items-baseline gap-2 pl-4 text-xs text-zinc-500">
                                <span className="font-mono">{plyLabel(at.ply - 1, at.reply)}</span>
                                <span className="text-zinc-600">
                                  {at.forced ? 'best reply' : 'their reply from your line'}
                                </span>
                              </div>
                            )}
                            <div className="flex items-baseline gap-2 text-sm">
                              <span className={`h-1.5 w-1.5 rounded-full shrink-0 translate-y-[-1px] ${TONE[said.tone].dot}`} />
                              <span className="font-mono text-zinc-100">{plyLabel(at.ply, entry.san)}</span>
                              {entry.mark && isFault(entry.mark) && (
                                <span className={`font-mono ${markColor(entry.mark)}`}>{entry.mark}</span>
                              )}
                              <span className={`text-xs ${TONE[said.tone].text}`}>{said.label}</span>
                              {entry.cpAfter !== null && (
                                <span className="ml-auto font-mono text-xs text-zinc-500">
                                  {formatEval(entry.cpAfter, card.color)}
                                </span>
                              )}
                            </div>
                          </li>
                        )
                      })}
                      {gaveUp && (
                        <li className="flex flex-col gap-1">
                          {stepIndex > 0 && step.reply && (
                            <div className="flex items-baseline gap-2 pl-4 text-xs text-zinc-500">
                              <span className="font-mono">{plyLabel(step.ply - 1, step.reply)}</span>
                              <span className="text-zinc-600">
                                {step.forced ? 'best reply' : 'their reply from your line'}
                              </span>
                            </div>
                          )}
                          <div className="flex items-baseline gap-2 text-sm">
                            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${TONE.none.dot}`} />
                            <span className="font-mono text-zinc-500">{plyLabel(step.ply, '…')}</span>
                            <span className="text-xs text-zinc-500">gave up here</span>
                          </div>
                        </li>
                      )}
                    </ol>
                  )}
                </div>
              )}

              {!held && (
              <>
              <div className={`border rounded-lg px-3 py-3 flex flex-col gap-3 ${TONE.good.box}`}>
              <span className={`font-semibold text-sm ${TONE.good.text}`}>Answer</span>
              {/*
                The comparison, as one aligned grid: what the game had, what is on file, and
                the engine's line on demand. Each label was its own loose line before, in a
                different size from the text beside it, which is what read as disjointed.
              */}
              <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2.5 items-baseline text-sm">
                {card.from !== 'exercise' && (
                  <>
                    <dt className={LABEL}>In the game</dt>
                    <dd className="font-mono text-zinc-300">
                      {plyLabel(card.ply, card.played)}
                      {card.playedTag && isFault(card.playedTag) && (
                        <span className={`${markColor(card.playedTag)}`}> {card.playedTag}</span>
                      )}
                    </dd>
                  </>
                )}

                {card.from === 'exercise' && card.proposed.length > 0 && (
                  <>
                    <dt className={LABEL}>Your solution</dt>
                    <dd className="flex flex-col gap-1 min-w-0">
                      {card.proposed.map((move, index) => (
                        <p key={index}>
                          <span className="font-mono text-emerald-400">{formatLine(card.ply, move.line)}</span>
                          {move.why && <span className="text-zinc-400"> — {move.why}</span>}
                        </p>
                      ))}
                    </dd>
                  </>
                )}

                {startBest && (
                  <>
                    <dt className={LABEL}>Engine&apos;s pick</dt>
                    <dd className="font-mono text-zinc-300">{plyLabel(card.ply, startBest)}</dd>
                  </>
                )}

                {/*
                  Played out from the last position you were asked about, a ply pair per
                  press, into the board above — so stepping back through it and branching
                  off it are the board's own controls.
                */}
                <dt className={LABEL}>Best line</dt>
                <dd className="flex flex-col gap-2 min-w-0">
                  {solution.length > 0 && (
                    <span className="font-mono text-emerald-400">{formatLine(card.ply, solution)}</span>
                  )}
                  <div className="flex items-center gap-2 flex-wrap">
                    <button onClick={walkSolution} disabled={walking} className={BUTTON}>
                      {walking ? (
                        <span className="flex items-center gap-1.5">
                          <Spinner size="w-3 h-3" /> Reading…
                        </span>
                      ) : solution.length === 0 ? (
                        'Show the line'
                      ) : (
                        'Next moves'
                      )}
                    </button>
                    {solution.length > 0 && !walking && path.length > 0 && (
                      <button onClick={() => setPath([])} className={BUTTON}>
                        Back to the position
                      </button>
                    )}
                  </div>
                </dd>
              </dl>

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

              </div>
              </div>
              <div className="flex flex-col gap-2 text-sm">
                {/*
                  The write-up, shown and edited in one place.
                  
                  It is here rather than above the fold because it IS the answer: what
                  you were going for, why it went wrong and what you would play instead
                  are the three things a drill exists to withhold. Writing it is offered
                  at the one moment the position is still in front of you — which is the
                  moment the review form has always had to reconstruct days later.
                */}
                {!canReview && <TagLinks tags={card.tags} groups={tagGroups ?? []} />}
                {canReview && (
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
                )}
              </div>
              </>
              )}
            </>
          )}

          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
      </div>

      {answer && (
        <>
          {/*
            On a phone these stay at the foot of the screen, with the verdict: the board
            fills the screen there, so what the move was worth and what to press next were
            both under it. Out here rather than in the column so that they are pinned from
            the moment the card is on screen, and not only once you scroll to the answer. Not
            while the write-up is open, where the keyboard has taken half the screen
            and a press on Next would throw away what you are typing.
          */}
          <div
            key={held ? 'held' : 'shown'}
            ref={focusFirst}
            className="max-sm:group-has-[textarea]/card:static max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-2 max-sm:px-4 max-sm:pt-2 max-sm:pb-3 max-sm:border-t border-zinc-800 bg-zinc-900 flex flex-col gap-2"
          >
            {outcome && (
              <p className="sm:hidden text-xs text-zinc-400 truncate">
                <span className={`font-semibold text-sm ${TONE[outcome.tone].text}`}>{outcome.title}</span> {outcome.detail}
              </p>
            )}
            <div className="flex items-center gap-2 max-sm:flex-wrap max-sm:*:h-11 max-sm:*:flex-auto">
              {held && (
                <>
                  <button
                    onClick={() => setRevealed(true)}
                    className="px-4 py-2 text-sm font-medium bg-emerald-400 text-emerald-950 rounded-lg hover:bg-emerald-300 transition-colors"
                  >
                    Show answer
                  </button>
                  <button
                    onClick={tryAgain}
                    title="Back to the position. This go is not counted, right or wrong."
                    className="px-4 py-2 text-sm font-medium border border-zinc-700 text-zinc-200 rounded-lg hover:border-zinc-500 transition-colors"
                  >
                    Try again
                  </button>
                </>
              )}
              <Button
                onClick={onNext}
                size="md"
              >
                Next{held ? <span className="max-sm:hidden"> position</span> : ' position'}
              </Button>
              {playFromHere?.(!held)}
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap px-2 sm:px-0 pb-3 sm:pb-0">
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
    </section>
  )
}
