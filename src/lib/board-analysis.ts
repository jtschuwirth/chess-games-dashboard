/**
 * Whether a board evaluates what is on it, kept per device.
 *
 * It is a **setting rather than a prop** for the reason the engine mode and the folded
 * panels are: it is an answer about how you like to work, not about the screen you are
 * on, so turning it on over a drill position should leave it on over a pattern's example
 * and a model game. Every board in the app reads this one store, so there is one answer
 * and no screen can disagree with another about it.
 *
 * `localStorage` and a module-level listener set, the shape the folded panels already
 * take — read through `useSyncExternalStore` with a server snapshot of the default, so
 * nothing flashes and nothing sets state in an effect.
 */

const KEY = 'board-analysis'

export interface AnalysisSettings {
  /** Whether the engine reads the position on the board at all. */
  on: boolean
  /** How many lines it is asked for, which is what the panel shows. */
  lines: number
}

/** How many lines may be asked for. More than this is a panel nobody reads. */
export const MAX_LINES = 5

export const DEFAULT_ANALYSIS: AnalysisSettings = { on: false, lines: 3 }

let current: AnalysisSettings | null = null
const listeners = new Set<() => void>()

function read(): AnalysisSettings {
  if (typeof window === 'undefined') return DEFAULT_ANALYSIS
  try {
    const stored = window.localStorage.getItem(KEY)
    if (!stored) return DEFAULT_ANALYSIS
    const parsed = JSON.parse(stored) as Partial<AnalysisSettings>
    return {
      on: parsed.on === true,
      lines: Math.min(MAX_LINES, Math.max(1, Math.round(Number(parsed.lines) || DEFAULT_ANALYSIS.lines))),
    }
  } catch {
    return DEFAULT_ANALYSIS
  }
}

export function subscribeAnalysis(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * The snapshot `useSyncExternalStore` reads, which has to be the *same object* until
 * something changes — a fresh parse per render is a new identity every time, which the
 * store reads as an endless stream of updates.
 */
export function analysisSettings(): AnalysisSettings {
  if (current === null) current = read()
  return current
}

export function serverAnalysis(): AnalysisSettings {
  return DEFAULT_ANALYSIS
}

export function setAnalysis(next: Partial<AnalysisSettings>): void {
  current = { ...analysisSettings(), ...next }
  try {
    window.localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // a device that refuses storage still gets the setting for this visit
  }
  listeners.forEach(listener => listener())
}

/**
 * The evaluation as a share of the bar, in White's frame.
 *
 * Lichess's own curve rather than a linear scale, and for the reason every eval bar
 * uses one: a pawn is the difference between a level game and a better one, where the
 * difference between +8 and +9 is nothing at all, so a linear bar spends most of its
 * length on distinctions nobody needs and none on the one that matters.
 */
export function evalShare(cpForWhite: number): number {
  return 1 / (1 + Math.exp(-0.00368208 * cpForWhite))
}
