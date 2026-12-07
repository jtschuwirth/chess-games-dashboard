/**
 * The move loop: a written-down procedure for choosing a move, and the games played
 * slowly enough to run it.
 *
 * The method is Azel Chua's, twice over. Pass 1 is his **burger** in its own three steps
 * — count the material, read the threats, find the candidates worth calculating. Pass 2,
 * asked only when the burger came back with nothing concrete, is his **evaluation
 * technique**: five points — material, king safety, piece activity, centre control,
 * pawn structure — each judged equal, White better or Black better, and ranked in that
 * order. The highest point you lead on is what the position is played for, even where a
 * lower one offers a target: a lead in activity is pressed before a better structure is
 * cashed, because activity is the one that goes away if you wait. It ends in candidates,
 * the way the burger does, so both branches arrive at Pass 3 with a move.
 *
 * Around them, a **book** pass in front, because a move you have already decided is not
 * a move to think about; and a **commit** pass at the end, unconditional, which is where
 * the evaluation is written and then the blunder check run. The evaluation is last on
 * purpose: a number has to come out of having read the position, and a box for it at the
 * top of the form invited one before anything had been read.
 *
 * **The steps are the failure vocabulary.** Every one of them produces something you
 * write down at the time, which is the whole reason the loop is worth recording: without
 * a per-step artefact a post-mortem can only say the move was bad, and "the algorithm
 * did not work" trains nothing. With one, a mistake is filed under the step that should
 * have caught it, and that is a row you can count over months.
 *
 * **And none of that is code any more.** The loop was a table in this file, rewritten
 * three times as a deploy for a matter of procedure. The steps are documents now, set up
 * at `/daily/steps`: what each asks, its checklist, its order, the group it reads under.
 * What stays here is the part that is a different box and a different reading — the four
 * kinds — and the two branches the loop has. `STARTER_STEPS` is the method as it stood
 * when that changed, pressed once by an account with no loop and then edited.
 */
import { colorAt, fromPgn, mainLine, START_FEN, toPgn, type MoveTree } from './movetree'
import type {
  CalcLine,
  Color,
  DailyGame,
  MoveFailureId,
  MoveLog,
  MoveStep,
  MoveStepId,
  MoveStepKind,
  MoveStepPoint,
  MoveStepWhen,
  NewDailyGame,
  NewMoveStep,
  SyncedGame,
  TechniqueVerdict,
} from '@/types/chess'

/* ------------------------------------------------------------- the loop */

export const MOVE_STEP_KINDS: MoveStepKind[] = [
  'text',
  'calc',
  'gate',
  'eval',
  'chips',
  'reminder',
]

/**
 * What each kind of step is, said where it is chosen.
 *
 * Short on purpose, the rule `SECTION_KINDS` already follows: each entry is a different
 * box and a different reading, and a step you cannot file under one of them is usually
 * two steps. Everything above this — what it is called, what it asks, what order it comes
 * in, which group it reads under — is yours.
 */
export const MOVE_STEP_KIND: Record<
  MoveStepKind,
  { label: string; about: string }
> = {
  text: { label: 'A written answer', about: 'a box you write the reading into' },
  gate: {
    label: 'A gate',
    about: 'yes or no, and the steps marked “only when quiet” are asked on no',
  },
  eval: {
    label: 'The evaluation',
    about: 'what the position is worth, as a number from White’s side',
  },
  chips: {
    label: 'Points judged',
    about: 'a verdict on each of a few named points, highest first',
  },  calc: {
    label: 'Calculation',
    about: 'the lines you calculated as text, with sub-variations, each marked holds or rejected',
  },
  reminder: {
    label: 'A reminder',
    about: 'nothing to write — a step you do, like playing the move',
  },
}

export const MOVE_STEP_WHENS: MoveStepWhen[] = ['always', 'out-of-book', 'quiet', 'book']

/** When a step is asked, said as the condition rather than as a branch name. */
export const MOVE_STEP_WHEN: Record<MoveStepWhen, string> = {
  always: 'every move',
  'out-of-book': 'once out of book',
  quiet: 'only when the gate came back no',
  book: 'only while still in book',
}

export function readStepKind(raw: unknown): MoveStepKind | null {
  return typeof raw === 'string' && (MOVE_STEP_KINDS as string[]).includes(raw)
    ? (raw as MoveStepKind)
    : null
}

export function readStepWhen(raw: unknown): MoveStepWhen {
  return typeof raw === 'string' && (MOVE_STEP_WHENS as string[]).includes(raw)
    ? (raw as MoveStepWhen)
    : 'out-of-book'
}

/** A step with nothing in it, which is what the editor opens with. */
export function newMoveStep(kind: MoveStepKind, order: number, createdAt: number): NewMoveStep {
  return {
    kind,
    title: '',
    prompt: '',
    when: kind === 'eval' ? 'always' : 'out-of-book',
    order,
    createdAt,
    ...(kind === 'chips' ? { points: [] } : {}),
  }
}

/** A point of a `chips` step, with an id that will outlive its wording. */
export function newStepPoint(label = ''): MoveStepPoint {
  return { id: Math.random().toString(36).slice(2, 10), label }
}

/**
 * A step in the shape Firestore will take.
 *
 * Every optional field set or left out and never assigned, since an `undefined` value
 * rejects the whole document rather than the field — and an option the kind does not
 * offer is dropped, so a step re-filed from `chips` to `text` does not keep a list of
 * points to be read back the moment it is `chips` again.
 */
export function moveStepBody(step: NewMoveStep): NewMoveStep {
  const body: NewMoveStep = {
    kind: step.kind,
    title: step.title.trim(),
    prompt: step.prompt.trim(),
    when: step.when,
    order: step.order,
    createdAt: step.createdAt,
  }

  const checklist = (step.checklist ?? []).map(line => line.trim()).filter(Boolean)
  if (checklist.length > 0) body.checklist = checklist

  // kept whatever the kind, so a step switched away from points and back keeps them
  {
    const points = (step.points ?? [])
      .map(point => ({ id: point.id, label: point.label.trim() }))
      .filter(point => point.label.length > 0)
    if (points.length > 0) body.points = points
  }

  const group = (step.group ?? '').trim()
  if (group.length > 0) body.group = group

  return body
}

export function moveStepChanged(a: NewMoveStep, b: NewMoveStep): boolean {
  return JSON.stringify(moveStepBody(a)) !== JSON.stringify(moveStepBody(b))
}

/** Whether a step says anything, which is what the save button asks. */
export function moveStepHasContent(step: NewMoveStep): boolean {
  return step.title.trim().length > 0 || step.prompt.trim().length > 0
}

/**
 * A stored step in the shape the code expects, or nothing.
 *
 * Nothing for a document whose kind the code does not know, because the kind decides
 * which box is drawn and there is no default that would be the right one — the rule
 * `normalizeSectionTemplate` already follows.
 */
export function normalizeMoveStep(raw: unknown): MoveStep | null {
  if (!raw || typeof raw !== 'object') return null
  const stored = raw as Partial<MoveStep> & { id?: string }
  const kind = readStepKind(stored.kind)
  if (!kind || typeof stored.id !== 'string' || stored.id.length === 0) return null

  const step: MoveStep = {
    id: stored.id,
    kind,
    title: typeof stored.title === 'string' ? stored.title : '',
    prompt: typeof stored.prompt === 'string' ? stored.prompt : '',
    when: readStepWhen(stored.when),
    order: typeof stored.order === 'number' ? stored.order : 0,
    createdAt: typeof stored.createdAt === 'number' ? stored.createdAt : 0,
  }

  if (Array.isArray(stored.checklist)) {
    const checklist = stored.checklist.filter((line): line is string => typeof line === 'string')
    if (checklist.length > 0) step.checklist = checklist
  }

  // read whatever the kind: a step switched away from points keeps its list, so
  // switching it back finds the verdicts already pressed against those ids
  if (Array.isArray(stored.points)) {
    const points = stored.points.filter(
      (point): point is MoveStepPoint =>
        !!point && typeof point.id === 'string' && typeof point.label === 'string',
    )
    if (points.length > 0) step.points = points
  }

  if (typeof stored.group === 'string' && stored.group.trim().length > 0) {
    step.group = stored.group.trim()
  }
  if (typeof stored.updatedAt === 'number') step.updatedAt = stored.updatedAt

  return step
}

/** The loop in the order it is asked: by `order`, then by when it was written. */
export function sortSteps(steps: MoveStep[]): MoveStep[] {
  return [...steps].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
}

/**
 * The groups the loop reads as, in the order its steps come in.
 *
 * Derived from the steps rather than stored, so naming a group is the whole of making
 * one and there is no list to keep in step with the steps that name it — the rule
 * `studyTagsIn` and `timeControlsIn` already follow. An ungrouped step reads under the
 * empty name, which the screen draws as no heading at all.
 */
export function stepGroups(steps: MoveStep[]): { name: string; steps: MoveStep[] }[] {
  const groups: { name: string; steps: MoveStep[] }[] = []
  for (const step of sortSteps(steps)) {
    const name = step.group ?? ''
    const last = groups[groups.length - 1]
    if (last && last.name === name) last.steps.push(step)
    else groups.push({ name, steps: [step] })
  }
  return groups
}

/** What a step is called, falling back to something rather than to nothing. */
export function stepTitle(step: MoveStep): string {
  return step.title.trim() || MOVE_STEP_KIND[step.kind].label
}

/** The gate of the loop: the first `gate` step, or nothing where you have written none. */
export function gateStep(steps: MoveStep[]): MoveStep | null {
  return sortSteps(steps).find(step => step.kind === 'gate') ?? null
}

/**
 * Which steps a move is asked.
 *
 * Two branches, and they are the whole reason the form is worth filling in rather than
 * being a sheet of boxes you learn to skip half of.
 *
 * **Book is the first, and it is nearly terminal.** A move your preparation already
 * decided is not a move to think about, so asking what their threats are is asking you to
 * justify a move you are not choosing — the kind of question that gets answered "as
 * usual" four times and then stops being read at all. What survives it is whatever you
 * marked `always`, which should be the commit check: playing a prepared move blind is
 * exactly how a prepared line gets walked into.
 *
 * The second is the gate: something concrete takes the `quiet` steps off, because there
 * was nothing quiet to read.
 */
export function stepsFor(steps: MoveStep[], concrete: boolean, inBook = false): MoveStep[] {
  return sortSteps(steps).filter(step => {
    if (step.when === 'book') return inBook
    if (inBook) return step.when === 'always'
    if (step.when === 'quiet') return !concrete
    return true
  })
}

/**
 * Everything a move can be filed under: the steps, then the two that are failures
 * without being steps. `none` sits last because it is the answer you reach after trying
 * the others, not one of them.
 */
export function failureIds(steps: MoveStep[]): MoveFailureId[] {
  return [...sortSteps(steps).map(step => step.id), 'gate', 'none']
}

/** What a filing is called. A step the loop no longer holds has no name to give. */
export function failureLabel(steps: MoveStep[], id: MoveFailureId): string {
  if (id === 'gate') return 'The gate went the wrong way'
  if (id === 'none') return 'No step would have caught it'
  const step = steps.find(entry => entry.id === id)
  return step ? stepTitle(step) : 'A step the loop no longer has'
}

/**
 * The loop as it stands today, for an account that has not written one.
 *
 * Azel Chua's burger and his evaluation technique, with a book pass in front and a
 * commit pass at the end — which is what the table in this file used to hold, kept as a
 * starting point rather than as the method: it is pressed once and then edited, which is
 * the whole point of the steps having become documents.
 *
 * `createdAt` is left to the writer, which stamps one per step so the order it is written
 * in is the order it reads in.
 */
export const STARTER_STEPS: Omit<NewMoveStep, 'createdAt'>[] = [
  {
    kind: 'text',
    group: 'Book',
    title: 'Am I still in a line I have saved?',
    prompt: 'the line, and where they left it',
    when: 'book',
    order: 0,
  },
  {
    kind: 'text',
    group: 'Burger',
    title: 'Material',
    prompt: 'the count — who is up, and by what',
    when: 'out-of-book',
    order: 1,
  },
  {
    kind: 'text',
    group: 'Burger',
    title: 'Existing and potential threats',
    prompt: 'both sides, one per line: the piece, the square, who is attacking it',
    checklist: [
      'unprotected — attackers equal defenders, 0 for 0 as much as 2 for 2',
      'hanging — attackers outnumber defenders',
      'x-ray attacks',
      'mating possibilities',
      'trappable pieces',
      'pinned, pinnable, forkable and skewerable pieces',
      'critical lines and squares',
    ],
    when: 'out-of-book',
    order: 2,
  },
  {
    kind: 'text',
    group: 'Burger',
    title: 'Candidates, calculated',
    prompt: 'one per line: the move, the line, what it is worth',
    checklist: [
      'the threats above are the candidate list, forcing or not',
      'only if they came back empty: checks, then captures, then threats',
      'what you are hunting for is a move that shifts the ledger — two of theirs hanging ' +
        'and one move to cover both',
      'a candidate that fails names the fault: the next one has to fix that fault, not be ' +
        'a fresh guess',
      'calculate each to a quiet position before judging it',
    ],
    when: 'out-of-book',
    order: 3,
  },
  {
    kind: 'gate',
    group: 'Burger',
    title: 'Did a candidate produce something concrete that survives their best reply?',
    prompt: 'the line it rests on',
    when: 'out-of-book',
    order: 4,
  },
  {
    kind: 'chips',
    group: 'Evaluate',
    title: 'Who is better, point by point?',
    prompt: 'what makes each one better — the piece, the square, the file',
    points: [
      { id: 'material', label: 'Material' },
      { id: 'king-safety', label: 'King safety' },
      { id: 'activity', label: 'Piece activity' },
      { id: 'centre', label: 'Centre control' },
      { id: 'structure', label: 'Pawn structure' },
    ],
    checklist: ['a point higher up outranks everything below it'],
    when: 'quiet',
    order: 5,
  },
  {
    kind: 'text',
    group: 'Evaluate',
    title: 'Candidates that press the lead',
    prompt: 'one per line: the move, how it grows the lead, what it is worth',
    checklist: [
      'the move that grows the highest lead, before one that cashes a lower one',
      'theirs as well — which of their leads must I not let grow',
      'a candidate that fails names the fault: the next one has to fix that fault',
      'calculate each to a quiet position before judging it',
    ],
    when: 'quiet',
    order: 6,
  },
  {
    kind: 'eval',
    group: 'Commit',
    title: 'What is the position worth, and off which line?',
    prompt: 'the line the figure is the value of',
    when: 'out-of-book',
    order: 7,
  },
  {
    kind: 'text',
    group: 'Commit',
    title: 'After my move: their checks, captures, threats',
    prompt: 'their best reply, and why I am still fine',
    checklist: [
      'what of mine is loose, or newly loose',
      'does it concede a square I named myself',
      'does it help the plan I wrote down for them',
      'if their reply refutes it, name the fault and look for the candidate that fixes ' +
        'that one thing',
    ],
    when: 'always',
    order: 8,
  },
]

/* --------------------------------------------------- points judged on a step */

export const VERDICT_WORD: Record<TechniqueVerdict, string> = {
  white: 'White',
  equal: '=',
  black: 'Black',
}

export const VERDICTS: TechniqueVerdict[] = ['white', 'equal', 'black']

export interface TechniqueLead {
  point: MoveStepPoint
  side: Color
}

/**
 * The highest point one side leads on, or nothing.
 *
 * The order of the step's points **is** the rule: two leads are not added up, the higher
 * one decides what to play for and the lower one is what you keep while doing it. So this
 * is read for one side at a time, because the step asks two questions — what is mine to
 * press, and what of theirs must I not let grow — and each answer is the first point down
 * the list that favours that side.
 */
export function techniqueLead(
  step: MoveStep,
  verdicts: Record<string, TechniqueVerdict> | undefined,
  side: Color,
): TechniqueLead | null {
  for (const point of step.points ?? []) {
    if (verdicts?.[point.id] === side) return { point, side }
  }
  return null
}

/** The verdicts in one line, for a log read back: `Material = · Piece activity White`. */
export function techniqueSummary(
  step: MoveStep,
  verdicts: Record<string, TechniqueVerdict> | undefined,
): string {
  return (step.points ?? [])
    .flatMap(point => {
      const verdict = verdicts?.[point.id]
      return verdict === undefined ? [] : [`${point.label} ${VERDICT_WORD[verdict]}`]
    })
    .join(' · ')
}

export function isFailureId(steps: MoveStep[], raw: string): raw is MoveFailureId {
  return (failureIds(steps) as string[]).includes(raw)
}

/**
 * Whether a filing says a step of the loop failed.
 *
 * `none` is stored and then left out of every tally, the rule the review form's "hard
 * to find" already follows: a move nothing would have caught must not read as a step
 * that failed, or the one row you would act on is inflated by the moves you could do
 * nothing about.
 */
export function blamesAStep(failed: MoveFailureId | undefined): boolean {
  return failed !== undefined && failed !== 'none'
}

/**
 * Whether your preparation still covers this move.
 *
 * Absent `leftBookAt` reads as still in book, which is true at the start of every game.
 * Derived from the one field rather than stored per move: a game leaves book once.
 */
export function inBookAt(game: DailyGame, ply: number): boolean {
  return game.leftBookAt === undefined || ply < game.leftBookAt
}

/**
 * The game with the end of your preparation moved to this move, or back off it.
 *
 * `out` sets the boundary here, so this move and everything after it is yours to find.
 * `in` puts it at your *next* move — saying this one is still book is saying the game
 * left book no earlier than the one after it — which is also how a mispress is undone
 * from the move it was made on.
 */
export function withBookEnd(game: DailyGame, ply: number, out: boolean): DailyGame {
  return { ...game, leftBookAt: out ? ply : ply + 2 }
}

/* ------------------------------------------------------------------- a log */

/**
 * Whether a step has been answered.
 *
 * Each kind answers it differently, which is what makes the kind worth having: a `chips`
 * step counts a pressed verdict, since the chips *are* the step and the box under them
 * only holds the reasons; an `eval` step counts a figure; a gate counts as asked and
 * answered either way, because no is an answer.
 */
export function stepAnswered(log: MoveLog, step: MoveStep): boolean {
  if ((log.answers[step.id] ?? '').trim().length > 0) return true
  if (step.kind === 'chips') return Object.keys(log.verdicts?.[step.id] ?? {}).length > 0
  if (step.kind === 'eval') return log.evaluation !== null || log.line.trim().length > 0
  if (step.kind === 'calc') return calcHasContent(log.calculations?.[step.id] ?? [])
  return step.kind === 'gate'
}

/** The log with one point of a step judged, or cleared by pressing it again. */
export function withVerdict(
  log: MoveLog,
  stepId: MoveStepId,
  pointId: string,
  verdict: TechniqueVerdict,
): MoveLog {
  const points = { ...(log.verdicts?.[stepId] ?? {}) }
  if (points[pointId] === verdict) delete points[pointId]
  else points[pointId] = verdict

  const verdicts = { ...log.verdicts }
  // left out rather than stored empty, the rule every optional field here follows
  if (Object.keys(points).length === 0) delete verdicts[stepId]
  else verdicts[stepId] = points

  const next: MoveLog = { ...log, verdicts }
  if (Object.keys(verdicts).length === 0) delete next.verdicts
  return next
}

/* --------------------------------------------------------- calculated lines */

/** A line with nothing in it yet, under a fresh id. */
export function newCalcLine(): CalcLine {
  return { id: Math.random().toString(36).slice(2, 10), text: '' }
}

function calcLineHasContent(line: CalcLine): boolean {
  return (
    line.text.trim().length > 0 ||
    (line.why ?? '').trim().length > 0 ||
    line.verdict !== undefined ||
    (line.children ?? []).some(calcLineHasContent)
  )
}

/** Whether any line of a calculation says anything. */
export function calcHasContent(lines: CalcLine[]): boolean {
  return lines.some(calcLineHasContent)
}

/**
 * The tree with one line changed, found by id wherever it sits.
 *
 * `update` returns the new line, or null to remove it — its sub-variations go with it,
 * because they are only variations *of* it. An emptied `children` or `why` is deleted
 * rather than left behind, the rule every optional field here follows.
 */
export function withCalcLine(
  lines: CalcLine[],
  id: string,
  update: (line: CalcLine) => CalcLine | null,
): CalcLine[] {
  const next: CalcLine[] = []
  for (const line of lines) {
    if (line.id === id) {
      const changed = update(line)
      if (changed) next.push(tidyCalcLine(changed))
      continue
    }
    if (line.children) {
      next.push(tidyCalcLine({ ...line, children: withCalcLine(line.children, id, update) }))
    } else {
      next.push(line)
    }
  }
  return next
}

/**
 * The tree with a line inserted straight after another, as its next sibling.
 *
 * What Enter does in a line: the next thing you calculate is usually the next candidate
 * at the same depth, not a reply to the one you just wrote.
 */
export function insertCalcLineAfter(
  lines: CalcLine[],
  afterId: string,
  inserted: CalcLine,
): CalcLine[] {
  const at = lines.findIndex(line => line.id === afterId)
  if (at !== -1) return [...lines.slice(0, at + 1), inserted, ...lines.slice(at + 1)]
  return lines.map(line =>
    line.children
      ? { ...line, children: insertCalcLineAfter(line.children, afterId, inserted) }
      : line,
  )
}

function tidyCalcLine(line: CalcLine): CalcLine {
  const tidy: CalcLine = { ...line }
  if (!tidy.verdict) delete tidy.verdict
  if (tidy.why === undefined || tidy.why.length === 0) delete tidy.why
  if (!tidy.children || tidy.children.length === 0) delete tidy.children
  return tidy
}

/** The log with one step's lines replaced, and the field left out once nothing is in it. */
export function withCalculation(log: MoveLog, stepId: MoveStepId, lines: CalcLine[]): MoveLog {
  const calculations = { ...log.calculations }
  if (lines.length === 0) delete calculations[stepId]
  else calculations[stepId] = lines

  const next: MoveLog = { ...log, calculations }
  if (Object.keys(calculations).length === 0) delete next.calculations
  return next
}

/** How many lines a calculation holds, sub-variations included, and how many were ruled out. */
export function calcCounts(lines: CalcLine[]): { lines: number; rejected: number; holds: number } {
  const counts = { lines: 0, rejected: 0, holds: 0 }
  const walk = (list: CalcLine[]) => {
    for (const line of list) {
      if (!calcLineHasContent(line)) continue
      counts.lines += 1
      if (line.verdict === 'rejected') counts.rejected += 1
      if (line.verdict === 'holds') counts.holds += 1
      walk(line.children ?? [])
    }
  }
  walk(lines)
  return counts
}

/** Stored lines in the shape the code expects; a line saying nothing at all is dropped. */
function readCalcLines(raw: unknown): CalcLine[] {
  if (!Array.isArray(raw)) return []
  const lines: CalcLine[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const stored = entry as Partial<CalcLine>
    const line: CalcLine = {
      id: typeof stored.id === 'string' && stored.id.length > 0 ? stored.id : newCalcLine().id,
      text: typeof stored.text === 'string' ? stored.text : '',
    }
    if (stored.verdict === 'holds' || stored.verdict === 'rejected') line.verdict = stored.verdict
    if (typeof stored.why === 'string' && stored.why.length > 0) line.why = stored.why
    const children = readCalcLines(stored.children)
    if (children.length > 0) line.children = children
    if (calcLineHasContent(line)) lines.push(line)
  }
  return lines
}

export function emptyLog(ply: number): MoveLog {
  return { ply, concrete: false, evaluation: null, line: '', answers: {} }
}

/**
 * An evaluation typed by hand, in pawns.
 *
 * `+1.5`, `1.5`, `-0.3` and `0` all read; anything else is nothing rather than a guess,
 * because a number nobody meant would be scored against the engine as though it were an
 * opinion.
 */
export function parseEvalInput(raw: string): number | null {
  const text = raw.trim().replace(/^\+/, '')
  if (text.length === 0) return null

  const value = Number(text)
  if (!Number.isFinite(value)) return null

  return Math.max(-99, Math.min(99, Math.round(value * 100) / 100))
}

/** An evaluation as it is written down: signed, two decimals, White's side. */
export function formatEvalGuess(value: number | null): string {
  if (value === null) return ''
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}`
}

/** Whether a log says anything, for dropping the ones opened and left. */
export function logHasContent(log: MoveLog): boolean {
  return (
    log.concrete ||
    log.evaluation !== null ||
    log.line.trim().length > 0 ||
    Object.values(log.verdicts ?? {}).some(points => Object.keys(points).length > 0) ||
    Object.values(log.calculations ?? {}).some(calcHasContent) ||
    Object.values(log.answers).some(answer => (answer ?? '').trim().length > 0)
  )
}

/**
 * How much of the loop a log answered, out of the steps that were asked of it.
 *
 * A gate is left out of both halves: it is answered by definition, so counting it would
 * put every move a step ahead of where it is.
 */
export function logProgress(
  steps: MoveStep[],
  log: MoveLog,
  inBook = false,
): { asked: number; answered: number } {
  // a reminder asks for nothing, so it cannot be left unanswered either
  const asked = stepsFor(steps, log.concrete, inBook).filter(
    step => step.kind !== 'gate' && step.kind !== 'reminder',
  )
  return { asked: asked.length, answered: asked.filter(step => stepAnswered(log, step)).length }
}

/* ---------------------------------------------------------------- the games */

/** The plies that are yours to play, by index into the move list. */
export function yourPlies(game: DailyGame, upTo: number): number[] {
  const plies: number[] = []
  for (let ply = 0; ply <= upTo; ply += 1) {
    if (colorAt(START_FEN, ply) === game.color) plies.push(ply)
  }
  return plies
}

/** Whether the move about to be played from this position is yours. */
export function isYourMove(color: Color, ply: number): boolean {
  return colorAt(START_FEN, ply) === color
}

export interface DailyProgress {
  /** Your moves played so far. */
  moves: number
  /** How many of them you wrote down. */
  logged: number
}

/**
 * How far through the game the writing is.
 *
 * Counted against *your* moves only. Theirs are positions to read, not moves to choose,
 * so counting them would leave a finished game reading as half done for ever.
 */
export function dailyProgress(game: DailyGame): DailyProgress {
  const yours = yourPlies(game, game.moves.length - 1)
  const logged = yours.filter(ply => {
    const log = game.logs[String(ply)]
    return log !== undefined && logHasContent(log)
  }).length

  return { moves: yours.length, logged }
}

/** The game as a tree, so one board component draws it like every other line. */
export function dailyTree(game: DailyGame): MoveTree {
  try {
    return fromPgn(game.pgn, START_FEN)
  } catch {
    return fromPgn('', START_FEN)
  }
}

/** The moves of a tree written back onto the game, after one was played on the board. */
export function dailyFromTree(game: DailyGame, tree: MoveTree): DailyGame {
  return { ...game, pgn: toPgn(tree), moves: mainLine(tree) }
}

/**
 * The finished game as an ordinary game document, so everything else can read it.
 *
 * This is the whole of how the post-mortem gets its evaluations: the app already turns
 * a pasted PGN into a game, and a game is what the engine, the review, the drill and
 * the mistakes dashboard all work on. Bringing a daily game in therefore costs nothing
 * new — and the post-mortem reads `analysis.moves` off it rather than running a second
 * engine of its own, which is the rule the analysis skill states outright.
 *
 * `sourceId` is the daily game's own id rather than a fingerprint of the moves. An
 * upload is fingerprinted so that pasting the same game twice lands on one document;
 * here the daily game *is* the identity, so re-bringing it in after a correction must
 * land on the same document and not mint a second one beside it.
 *
 * `timeControl` is empty and the class is `daily`. A daily game has no clock the rest of
 * the app can compare — per-move timing means nothing at three days a move — and an
 * invented control would put a chip in the Control row that nothing else matches.
 */
export function uploadFrom(game: DailyGame): SyncedGame {
  return {
    source: 'upload',
    sourceId: `daily${game.id}`,
    url: game.url ?? '',
    playedAt: game.createdAt,
    timeClass: 'daily',
    timeControl: '',
    color: game.color,
    result: game.result ?? 'draw',
    termination: 'unknown',
    opponent: game.opponent,
    opponentIsBot: false,
    opponentRating: null,
    userRating: null,
    eco: null,
    openingName: null,
    moves: game.moves,
    clocks: null,
  }
}

/* ------------------------------------------------------------ stored shapes */

/**
 * A stored filing, or nothing where the loop no longer holds the step it names.
 *
 * Nothing rather than the string, so the move reads as unfiled rather than as a row the
 * tally cannot count — the rule an unknown shape filter already follows. There is no
 * forward reading of a renamed step, and there does not need to be: a step's id is minted
 * once and survives every rewording, which is the whole reason it is a document rather
 * than a word in a table.
 */
export function readFailure(steps: MoveStep[], raw: unknown): MoveFailureId | null {
  if (typeof raw !== 'string') return null
  return isFailureId(steps, raw) ? raw : null
}

/**
 * A stored log in the shape the code expects.
 *
 * It does **not** drop an answer naming a step the loop no longer holds, and that is
 * deliberate: a step you have just reworded keeps its id, so the only thing this would
 * throw away is the writing you did under a step you removed — and the step may be coming
 * back. The screens read by step, so an orphan answer is simply not drawn.
 */
function normalizeLog(raw: unknown, ply: number): MoveLog | null {
  if (!raw || typeof raw !== 'object') return null
  const entry = raw as Partial<MoveLog>

  const answers: Record<string, string> = {}
  const stored = (entry.answers ?? {}) as Record<string, unknown>
  for (const [key, value] of Object.entries(stored)) {
    if (typeof value === 'string' && value.length > 0) answers[key] = value
  }

  const log: MoveLog = {
    ply: typeof entry.ply === 'number' ? entry.ply : ply,
    concrete: entry.concrete === true,
    evaluation: typeof entry.evaluation === 'number' ? entry.evaluation : null,
    line: typeof entry.line === 'string' ? entry.line : '',
    answers,
  }

  const verdicts: Record<string, Record<string, TechniqueVerdict>> = {}
  const storedVerdicts = (entry.verdicts ?? {}) as Record<string, unknown>
  for (const [stepId, points] of Object.entries(storedVerdicts)) {
    if (!points || typeof points !== 'object') continue
    const read: Record<string, TechniqueVerdict> = {}
    for (const [pointId, verdict] of Object.entries(points as Record<string, unknown>)) {
      if (verdict === 'white' || verdict === 'equal' || verdict === 'black') {
        read[pointId] = verdict
      }
    }
    if (Object.keys(read).length > 0) verdicts[stepId] = read
  }
  if (Object.keys(verdicts).length > 0) log.verdicts = verdicts

  const calculations: Record<string, CalcLine[]> = {}
  const storedCalculations = (entry.calculations ?? {}) as Record<string, unknown>
  for (const [stepId, lines] of Object.entries(storedCalculations)) {
    const read = readCalcLines(lines)
    if (read.length > 0) calculations[stepId] = read
  }
  if (Object.keys(calculations).length > 0) log.calculations = calculations

  if (typeof entry.minutes === 'number') log.minutes = entry.minutes
  if (typeof entry.failed === 'string' && entry.failed.length > 0) log.failed = entry.failed
  if (typeof entry.lesson === 'string' && entry.lesson.length > 0) log.lesson = entry.lesson

  return log
}

/**
 * A stored game in the shape the code expects.
 *
 * The moves are re-read from the PGN rather than trusted: the two are copies of one
 * thing and the PGN is the authority, the rule every line in this codebase follows.
 */
export function normalizeDailyGame(raw: DailyGame): DailyGame {
  const pgn = typeof raw.pgn === 'string' ? raw.pgn : ''

  let moves: string[] = []
  try {
    moves = mainLine(fromPgn(pgn, START_FEN))
  } catch {
    moves = []
  }

  const logs: Record<string, MoveLog> = {}
  const storedLogs = (raw.logs ?? {}) as Record<string, unknown>
  for (const [key, value] of Object.entries(storedLogs)) {
    const ply = Number(key)
    if (!Number.isInteger(ply) || ply < 0) continue
    const log = normalizeLog(value, ply)
    if (log) logs[key] = log
  }

  const game: DailyGame = {
    ...raw,
    opponent: typeof raw.opponent === 'string' ? raw.opponent : '',
    color: raw.color === 'black' ? 'black' : 'white',
    pgn,
    moves,
    logs,
    finished: raw.finished === true,
    note: typeof raw.note === 'string' ? raw.note : '',
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
  }

  if (
    typeof raw.leftBookAt !== 'number' ||
    !Number.isInteger(raw.leftBookAt) ||
    raw.leftBookAt < 0
  ) {
    delete game.leftBookAt
  }
  if (typeof raw.url !== 'string' || raw.url.trim().length === 0) delete game.url
  if (raw.result !== 'win' && raw.result !== 'loss' && raw.result !== 'draw') {
    delete game.result
  }
  if (typeof raw.gameId !== 'string' || raw.gameId.length === 0) delete game.gameId

  return game
}

/**
 * The stored shape, without the document id Firestore keeps separately.
 *
 * Every optional field is set or left out and never assigned `undefined` — Firestore
 * rejects the whole document over one of those, not the field. `updatedAt` is stamped
 * by the write, so a save can neither forget it nor round-trip a stale one.
 */
export function dailyBody(game: DailyGame): NewDailyGame {
  const body: NewDailyGame = {
    opponent: game.opponent,
    color: game.color,
    pgn: game.pgn,
    moves: game.moves,
    logs: game.logs,
    finished: game.finished,
    note: game.note,
    createdAt: game.createdAt,
  }

  if (game.leftBookAt !== undefined) body.leftBookAt = game.leftBookAt
  if (game.url && game.url.trim().length > 0) body.url = game.url.trim()
  if (game.result) body.result = game.result
  if (game.gameId) body.gameId = game.gameId

  return body
}
