import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  increment,
  setDoc,
  addDoc,
  deleteDoc,
  deleteField,
  updateDoc,
  runTransaction,
  query,
  orderBy,
  where,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore'
import { db } from './firebase'
import { readAll, readChanged, type Mark, type Source as ReadSource } from './changed-reads'
import { normalizeAnalysis } from './analysis'
import { normalizeOpening, openingBody } from './opening'
import {
  PATTERN_OPTIONAL_FIELDS,
  PATTERN_RETIRED_FIELDS,
  normalizePattern,
  patternBody,
  lineBody,
} from './pattern'
import {
  normalizeSettings,
  applySettings,
  type AnalysisSettings,
} from './settings'
import {
  TAG_KINDS,
  applyTagGroups,
  flatTags,
  normalizeTagGroups,
  type TagGroup,
  type TagKind,
} from './tags'
import { normalizePlan } from './plan'
import { normalizeGuide, withExerciseTags } from './exercise'
import { moveStepBody, normalizeDailyGame, normalizeMoveStep, sortSteps } from './daily'
import { normalizeStudyRecord, studyRecordBody } from './studies'
import { inTagOrder, type StudyTag } from './study-tags'
import { normalizeSectionTemplate, sectionTemplateBody } from './study-sections'
import { modelGameBody, normalizeModelGame } from './model-game'
import { drillBody, drillsFromPatterns, normalizeDrill, withCopiedTags } from './drill-position'
import { normalizePlayer, packGames, playerBody, unpackGames, type FetchedGame } from './players'
import { yearOf } from './days'
import { differs, isUnnamed, type UploadPatch } from './upload'
import {
  closingRatings,
  joinYears,
  mergeHistory,
  type RatingHistory,
} from './rating-history'
import type { DocumentData, Query, QuerySnapshot } from 'firebase/firestore'
import type { OpeningPractice } from './opening-drill'
import { packBook, unpackBook, type Book, type Repertoire } from './repertoire'
import { normalizeSavedFilters, type SavedFilter } from './saved-filters'
import type {
  Color,
  DailyGame,
  DrillStat,
  PracticeGame,
  DrillPosition,
  ExerciseGuide,
  GameRecord,
  GameReview,
  ModelGame,
  NewPlayer,
  PlayerRecord,
  SyncReach,
  MoveVerdict,
  NewDailyGame,
  NewExerciseGuide,
  NewOpeningLine,
  NewPattern,
  NewModelGame,
  NewStudyPlan,
  NewStudyRecord,
  MoveStep,
  NewMoveStep,
  NewStudySectionTemplate,
  OpeningLine,
  PatternDrillStat,
  PatternRecord,
  ReviewedMistake,
  Source,
  StoredAnalysis,
  StudyPlan,
  StudyRecord,
  StudySectionTemplate,
  SyncedGame,
  UserProfile,
} from '@/types/chess'

/** Firestore caps a batch at 500 writes. */
const BATCH_LIMIT = 400

export interface ReadOptions {
  /** Skip the local cache and bill a server read. */
  fresh?: boolean
}

/**
 * Cache-first reads. Firestore bills one read per document returned, and the dashboard
 * needs the whole games collection, so a server read on every page view burns the daily
 * quota within a few dozen visits. Syncs write through the cache, so a stale cache only
 * means another device synced — `fresh` forces the server when that matters.
 */
async function readDocs(query: Query, options?: ReadOptions): Promise<QuerySnapshot> {
  if (!options?.fresh) {
    try {
      const cached = await getDocsFromCache(query)
      if (!cached.empty) return cached
    } catch {
      // no IndexedDB (private window, prerender) — fall through to the server
    }
  }

  return getDocs(query)
}

/** The two collections big enough to be read by what changed. Every write to them stamps it. */
type Stamped = 'games' | 'patterns'

const stamp = () => ({ changedAt: serverTimestamp() })

/**
 * Cache first like `readDocs`; `fresh` asks the server only for what has changed since
 * this device last read the collection. See `lib/changed-reads.ts`.
 */
async function readStamped(
  userId: string,
  name: Stamped,
  order: ReturnType<typeof orderBy>,
  options?: ReadOptions,
): Promise<QuerySnapshot> {
  const ref = collection(db, 'users', userId, name)
  const ordered = query(ref, order)
  const source: ReadSource<QuerySnapshot> = {
    cached: () => getDocsFromCache(ordered),
    all: () => getDocs(ordered),
    changedSince: moment => getDocs(query(ref, where('changedAt', '>', new Date(moment)))),
    count: async () => (await getCountFromServer(ref)).data().count,
  }
  const key = `read-up-to:${userId}:${name}`
  // blocked storage costs the saving and not the read: no mark is a full read
  const mark: Mark = {
    get: () => {
      try {
        const stored = window.localStorage.getItem(key)
        return stored === null ? null : Number(stored)
      } catch {
        return null
      }
    },
    set: moment => {
      try {
        window.localStorage.setItem(key, String(moment))
      } catch {}
    },
  }

  if (options?.fresh) return readChanged(source, mark)
  try {
    const cached = await source.cached()
    if (!cached.empty) return cached
  } catch {
    // no IndexedDB (private window, prerender) — fall through to the server
  }
  return readAll(source, mark)
}

/**
 * A read that answers from the device and then from the server.
 *
 * The studies pages read half a dozen small collections fresh, because they are written
 * on one device and opened on another and a cache-first read shows whatever this device
 * last saw. That was right about correctness and cost a round trip per collection on
 * every page — the list, a study, back to the list — for documents that had almost never
 * changed.
 *
 * So a caller that can take a second answer passes `onFresh`: it is handed the device's
 * copy at once, the server is read behind it, and `onFresh` fires only if the two
 * differ. Your own writes are already in the device's copy — Firestore applies a write
 * locally before it is acknowledged — so there is nothing here to invalidate; the only
 * thing it can be behind on is another device, and that is what the second read is for.
 * A partial cache, which is what made `readDocs` untrustworthy for these, is corrected
 * by the same read rather than believed.
 *
 * A caller passing no `onFresh` gets exactly what it got before: one answer, from the
 * server unless it asked otherwise.
 */
export interface LiveReadOptions<T> extends ReadOptions {
  /** Called with the server's answer, when it differs from the one returned. */
  onFresh?: (value: T) => void
}

function revalidate<T>(seen: T, load: () => Promise<T>, onFresh: (value: T) => void): void {
  const before = JSON.stringify(seen)
  load()
    .then(fresh => {
      if (JSON.stringify(fresh) !== before) onFresh(fresh)
    })
    // the device's copy is already on screen; a failed second read leaves it there
    .catch(() => {})
}

async function readLive<T>(
  target: Query,
  map: (snapshot: QuerySnapshot) => T,
  options: LiveReadOptions<T> | undefined,
  freshByDefault: boolean,
  emptyIsAnAnswer = true,
): Promise<T> {
  const onFresh = options?.onFresh
  if (onFresh && !options?.fresh) {
    try {
      const cached = await getDocsFromCache(target)
      // empty is usually an answer — no model games yet — and the server corrects it if not
      if (emptyIsAnAnswer || !cached.empty) {
        const value = map(cached)
        revalidate(value, async () => map(await getDocs(target)), onFresh)
        return value
      }
    } catch {
      // no IndexedDB — fall through to the server
    }
  }
  return map(await readDocs(target, { fresh: options?.fresh ?? freshByDefault }))
}

const EMPTY_PROFILE: UserProfile = {
  chesscomUsername: null,
  lichessUsername: null,
  lastSyncAt: null,
}

/** Deterministic doc id so a re-sync lands on the same document instead of duplicating. */
export function gameDocId(source: Source, sourceId: string): string {
  return `${source}_${sourceId}`
}

/* ---------------------------------------------------------------- profile */

/** The raw user document, cache-first. The profile and the settings both live in it. */
async function getProfileDoc(
  userId: string,
  options?: ReadOptions,
): Promise<Record<string, unknown> | null> {
  const ref = doc(db, 'users', userId)
  let snapshot = null

  if (!options?.fresh) {
    try {
      snapshot = await getDocFromCache(ref)
    } catch {
      snapshot = null
    }
  }

  if (!snapshot || !snapshot.exists()) snapshot = await getDoc(ref)
  return snapshot.exists() ? snapshot.data() : null
}

export async function getProfile(userId: string, options?: ReadOptions): Promise<UserProfile> {
  const data = (await getProfileDoc(userId, options)) as Partial<UserProfile> | null
  if (!data) return { ...EMPTY_PROFILE }
  return {
    chesscomUsername: data.chesscomUsername ?? null,
    lichessUsername: data.lichessUsername ?? null,
    lastSyncAt: data.lastSyncAt ?? null,
    ...(data.syncReach ? { syncReach: data.syncReach } : {}),
  }
}

export async function saveProfile(userId: string, profile: Partial<UserProfile>): Promise<void> {
  await setDoc(doc(db, 'users', userId), profile, { merge: true })
}

/* ------------------------------------------------------------------ games */

/**
 * Everything on the account that the pure functions read through a module value.
 *
 * Two things qualify, and both for the same reason: the analysis thresholds, because
 * the marks are re-derived as the games are read and a mark derived from the defaults
 * and then shown under your own bands would be two answers to one question; and the tag
 * vocabulary, because every screen that groups a tag would otherwise have it threaded
 * through from whichever page did the loading.
 *
 * One read for both, because they are two fields of one document and reading it twice
 * to fill two caches would be a billed read to answer a question already answered.
 */
interface AccountConfig {
  analysis: AnalysisSettings
  tags: TagGroup[]
}

const configCache = new Map<string, Promise<AccountConfig>>()

function getConfig(userId: string, options?: ReadOptions): Promise<AccountConfig> {
  const cached = options?.fresh ? undefined : configCache.get(userId)
  if (cached) return cached

  /*
    A failed read is not cached as "the defaults": the tag editor would then show the seed
    list, and saving it would write the seed over the real vocabulary. The error reaches
    the page's own LoadError, and the next read tries again.
  */
  const loading = getProfileDoc(userId, options)
    .then(data => {
      const raw = (data ?? {}) as { analysis?: Partial<AnalysisSettings>; tags?: unknown }
      return { analysis: normalizeSettings(raw.analysis), tags: normalizeTagGroups(raw.tags) }
    })
    .then(loaded => {
      applySettings(loaded.analysis)
      applyTagGroups(loaded.tags)
      return loaded
    })
  loading.catch(() => configCache.delete(userId))

  configCache.set(userId, loading)
  return loading
}

export function getSettings(userId: string): Promise<AnalysisSettings> {
  return getConfig(userId).then(config => config.analysis)
}

/** The account's own tag vocabulary. Seeded from `DEFAULT_TAG_GROUPS` until one is saved. */
export function getTagGroups(userId: string, options?: ReadOptions): Promise<TagGroup[]> {
  return getConfig(userId, options).then(config => config.tags)
}

/** Replaces whichever field was saved, and leaves the other exactly as it was. */
async function saveConfig(userId: string, patch: Partial<AccountConfig>): Promise<AccountConfig> {
  const current = await getConfig(userId)
  const next: AccountConfig = { ...current, ...patch }

  /*
    `winningSlip` is cleared rather than left alone — the `main` trap one level down. A
    merge write leaves a field nobody writes any more in the document, and
    `normalizeSettings` reads that one forward into `grades`, so an override you had just
    cleared would come straight back on the next read.
  */
  await setDoc(
    doc(db, 'users', userId),
    patch.analysis
      ? { analysis: { ...next.analysis, winningSlip: deleteField() } }
      : { tags: next.tags },
    { merge: true },
  )

  applySettings(next.analysis)
  applyTagGroups(next.tags)
  configCache.set(userId, Promise.resolve(next))
  return next
}

export async function saveSettings(
  userId: string,
  analysis: AnalysisSettings,
): Promise<AnalysisSettings> {
  const next = await saveConfig(userId, { analysis: normalizeSettings(analysis) })
  return next.analysis
}

/**
 * The vocabulary, written whole.
 *
 * It replaces rather than merges, because a group you removed has to actually go — an
 * array field is overwritten by a write, which is the one shape where Firestore's merge
 * does what is wanted here without a `deleteField` dance.
 */
export async function saveTagGroups(userId: string, groups: TagGroup[]): Promise<TagGroup[]> {
  const next = await saveConfig(userId, { tags: normalizeTagGroups(groups) })
  return next.tags
}

export async function getGames(userId: string, options?: ReadOptions): Promise<GameRecord[]> {
  const thresholds = await getSettings(userId)
  const snapshot = await readStamped(userId, 'games', orderBy('playedAt', 'desc'), options)

  // the one place a stored game becomes the shape the rest of the code expects: the
  // marks are re-derived here, so moving a threshold never means re-analysing anything
  return snapshot.docs.map(d => toGame(d.id, d.data(), thresholds))
}

function toGame(id: string, data: DocumentData, thresholds: AnalysisSettings): GameRecord {
  const game = { ...data, id } as GameRecord
  return game.analysis
    ? { ...game, analysis: normalizeAnalysis(game.analysis, thresholds) }
    : game
}

/** One game off the server, for one this device's copy is missing. Null when there is none. */
export async function getGame(userId: string, gameId: string): Promise<GameRecord | null> {
  const thresholds = await getSettings(userId)
  const snapshot = await getDoc(doc(db, 'users', userId, 'games', gameId))
  return snapshot.exists() ? toGame(snapshot.id, snapshot.data(), thresholds) : null
}

export interface SaveGamesResult {
  added: GameRecord[]
  /** Games already stored that came back different, and were rewritten. */
  updated: number
  /** Games already stored exactly as they came. Nothing was written for them. */
  unchanged: number
}

/**
 * Upserts the fetched games that are new or have changed. A write is billed, and most of
 * what a sync reads back is what it read last time. `merge` leaves anything not in the
 * payload alone.
 */
export async function saveGames(userId: string, games: SyncedGame[]): Promise<SaveGamesResult> {
  const stored = await readStamped(userId, 'games', orderBy('playedAt', 'desc'))
  const existing = new Map(stored.docs.map(d => [d.id, d.data()]))
  const seen = new Set<string>()
  const changed: { id: string; body: Partial<SyncedGame> }[] = []
  let unchanged = 0
  const added: GameRecord[] = []

  for (const game of games) {
    const id = gameDocId(game.source, game.sourceId)
    if (seen.has(id)) continue

    seen.add(id)
    const before = existing.get(id)
    const body: Partial<SyncedGame> = { ...game }
    if (before && game.source === 'upload') {
      // a re-pasted upload whose PGN names no clock must not wipe the one set on it by hand
      if (!game.timeControl) {
        delete body.timeControl
        delete body.timeClass
      }
      // nor one whose PGN names no opponent wipe the name typed in since
      if (isUnnamed(game.opponent)) delete body.opponent
      // nor one whose PGN names no round move a game placed in its round by hand
      if (game.round === undefined) {
        delete body.round
        delete body.playedAt
      }
    }

    if (!before) added.push({ ...game, id })
    if (!before || differs(body, before)) changed.push({ id, body })
    else unchanged++
  }

  if (changed.length === 0) return { added, updated: 0, unchanged }

  for (let i = 0; i < changed.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db)
    for (const { id, body } of changed.slice(i, i + BATCH_LIMIT)) {
      batch.set(
        doc(db, 'users', userId, 'games', id),
        { ...body, syncedAt: serverTimestamp(), ...stamp() },
        { merge: true },
      )
    }
    await batch.commit()
  }

  /*
    The rating history is kept current here rather than by each caller, so no write path
    can forget it. It is rebuilt from every stored game rather than from this batch
    alone: the batch's last game of a day is not necessarily the day's last game, and
    merging a stale close over a real one would quietly corrupt the series. Reading the
    games back is cache-first and the writes above went through that cache.
  */
  await refreshRatingHistory(userId)

  return { added, updated: changed.length - added.length, unchanged }
}

/** Rebuilds the stored rating history from every game. `mergeHistory` says what it may drop. */
export async function refreshRatingHistory(userId: string): Promise<void> {
  try {
    const all = await getGames(userId)
    const stored = await getRatingHistory(userId)
    await saveRatingHistory(userId, mergeHistory(stored, closingRatings(all)), stored)
  } catch {
    // the write that called this has done its job; the history catches up next time
  }
}

/**
 * Analysis is written per game as it completes, so a long run can be stopped and
 * picked up later without losing the work already done.
 */
export async function saveAnalysis(
  userId: string,
  gameId: string,
  analysis: StoredAnalysis,
  annotatedPgn: string,
): Promise<void> {
  await patchGame(userId, gameId, { analysis, annotatedPgn })
}

/** Every write to one stored game. It merges, and it stamps the game as changed. */
async function patchGame(userId: string, gameId: string, patch: DocumentData): Promise<void> {
  await setDoc(doc(db, 'users', userId, 'games', gameId), { ...patch, ...stamp() }, { merge: true })
}

/**
 * Your own review of a game, written onto the game document. Keeping it there rather
 * than in a subcollection is what lets the dashboard filter and count reviews without
 * a single extra read: the games are already loaded.
 */
/**
 * An uploaded game's own facts — the day, the round, who it was against, the ratings, the
 * result, the clock — as the Edit form on its page hands them over, in one `merge` write
 * so the analysis, the review and the drills on it are untouched. `uploadPatch` builds it;
 * a cleared round or rating change is a `deleteField`, never a stored null.
 */
export async function updateUpload(userId: string, gameId: string, patch: UploadPatch): Promise<void> {
  const { round, ratingChange, ratingList, ...rest } = patch
  await patchGame(userId, gameId, {
    ...rest,
    round: round === null ? deleteField() : round,
    ratingChange: ratingChange === null ? deleteField() : ratingChange,
    ratingList: ratingList === null ? deleteField() : ratingList,
  })
  // an upload's rating is one of the OTB pools', so a corrected one has to reach the history
  await refreshRatingHistory(userId)
}

export async function saveReview(
  userId: string,
  gameId: string,
  draft: Omit<GameReview, 'reviewedAt'>,
): Promise<GameReview> {
  // stamped here rather than in the form: reading the clock during a render is not allowed
  const review: GameReview = { ...draft, reviewedAt: Date.now() }
  await patchGame(userId, gameId, { review })
  return review
}

/**
 * The variations you have played out on a game, as PGN.
 *
 * Its own write rather than part of the review: you can analyse a game without
 * writing a post-mortem, and the two should not be able to clear each other. A tree
 * holding nothing but the game itself is deleted rather than stored, so a game
 * nobody has branched reads as exactly that.
 */
export async function saveVariations(
  userId: string,
  gameId: string,
  pgn: string,
  hasBranches = true,
): Promise<void> {
  await patchGame(userId, gameId, { variationsPgn: hasBranches ? pgn : deleteField() })
}

export async function deleteReview(userId: string, gameId: string): Promise<void> {
  await patchGame(userId, gameId, { review: deleteField() })
}

/**
 * One entry of a review, written against the copy of the rest you were handed.
 *
 * The drill is the second place a move gets written up, and it has only ever seen one
 * move — so it must not be able to send a whole document. Everything else on the review
 * is taken from what was read and left alone, which is the bargain the review form's own
 * per-move Save already makes one screen along.
 *
 * A review left with no entries, no game note and no move notes is **deleted** rather
 * than stored empty. `hasReview` asks whether anything was written at all, so a document
 * carrying three empty fields would read as a game that had been looked at — and taking
 * the last entry off in the drill is exactly how that would happen.
 */
export async function saveReviewEntry(
  userId: string,
  gameId: string,
  review: GameReview | null,
  ply: number,
  entry: ReviewedMistake | null,
): Promise<GameReview | null> {
  const rest = (review?.mistakes ?? []).filter(other => other.ply !== ply)
  const mistakes = (entry ? [...rest, entry] : rest).sort((a, b) => a.ply - b.ply)
  const notes = review?.notes ?? ''
  const moveNotes = review?.moveNotes ?? []

  if (mistakes.length === 0 && notes.trim().length === 0 && moveNotes.length === 0) {
    await deleteReview(userId, gameId)
    return null
  }

  return saveReview(userId, gameId, {
    mistakes,
    notes,
    // an undefined field rejects the whole document, so it is set or left out
    ...(moveNotes.length > 0 ? { moveNotes } : {}),
  })
}

/**
 * Takes tags off every review and every exercise that carries them, all in one go: one at
 * a time, the second would write back a copy of the review still holding the first.
 *
 * Deleting a tag from the vocabulary has to mean deleting it, or the Mistake database
 * goes on counting a word that is no longer in the list and the only way to be rid of it
 * is to open each game and unpick it by hand. So the removal cascades.
 *
 * This is the one write in the app that touches many games at once, and it is affordable
 * for the same reason the second pass is: it only touches games that actually carry the
 * tag, which is a handful rather than a thousand. It is also the one write that cannot be
 * undone by writing the tag back — the entries that carried it are gone — so the control
 * that calls it asks first and says how many it will touch.
 *
 * Only `tags` is rewritten. An entry stripped of its last tag keeps its cause, its lines
 * and its reasoning: the tag was a label on the explanation, not the explanation.
 */
export async function removeTagsEverywhere(
  userId: string,
  games: GameRecord[],
  guides: ExerciseGuide[],
  tagIds: string[],
): Promise<void> {
  const carries = (tags: string[] | undefined) => (tags ?? []).some(tag => tagIds.includes(tag))
  const without = (tags: string[] | undefined) => (tags ?? []).filter(tag => !tagIds.includes(tag))

  const affected = games.filter(
    game =>
      (game.review?.mistakes ?? []).some(entry => carries(entry.tags)) ||
      (game.review?.moveNotes ?? []).some(note => carries(note.tags)),
  )

  await Promise.all([
    ...affected.map(game => {
      const review = game.review as GameReview
      const next: GameReview = {
        ...review,
        mistakes: (review.mistakes ?? []).map(entry => ({ ...entry, tags: without(entry.tags) })),
      }
      // written only when it is there: an undefined field rejects the whole document
      if (review.moveNotes) {
        next.moveNotes = review.moveNotes.map(note => ({ ...note, tags: without(note.tags) }))
      }

      return patchGame(userId, game.id, { review: next })
    }),
    // `updatedAt` is left alone: moving it would throw away a sheet being edited elsewhere
    ...guides
      .filter(guide => guide.exercises.some(exercise => carries(exercise.tags)))
      .map(guide =>
        setDoc(
          doc(db, 'users', userId, GUIDES, guide.id),
          { exercises: guide.exercises.map(one => withExerciseTags(one, without(one.tags))) },
          { merge: true },
        ),
      ),
  ])
}

/** How many games, entries and exercises a tag is on, for the warning before it is removed. */
export function tagFootprint(
  games: GameRecord[],
  guides: ExerciseGuide[],
  tagId: string,
): { games: number; entries: number; exercises: number } {
  let entries = 0
  let touched = 0

  for (const game of games) {
    const here =
      (game.review?.mistakes ?? []).filter(entry => (entry.tags ?? []).includes(tagId)).length +
      (game.review?.moveNotes ?? []).filter(note => (note.tags ?? []).includes(tagId)).length
    if (here > 0) {
      touched++
      entries += here
    }
  }

  const exercises = guides
    .flatMap(guide => guide.exercises)
    .filter(exercise => exercise.tags?.includes(tagId)).length

  return { games: touched, entries, exercises }
}

/**
 * One attempt at a drilled position, keyed by ply under the game.
 *
 * `merge` on a map field merges keys rather than replacing the map, so two positions
 * from the same game never overwrite each other's record.
 */
export async function saveDrillResult(
  userId: string,
  gameId: string,
  ply: number,
  stat: DrillStat,
): Promise<void> {
  await patchGame(userId, gameId, { drills: { [String(ply)]: stat } })
}

/** One game against Maia from a position of this one, merged in by when it started. */
export async function savePracticeGame(
  userId: string,
  gameId: string,
  played: PracticeGame,
): Promise<void> {
  await patchGame(userId, gameId, { practice: { [String(played.at)]: played } })
}

/**
 * Your record on one exercise, merged into the guide by the exercise's own id.
 *
 * The mirror of `saveDrillResult`: a map field, so two exercises answered in one session
 * do not overwrite each other, and the guide editor's own writes never touch it.
 */
export async function saveExerciseDrill(
  userId: string,
  guideId: string,
  exerciseId: string,
  stat: DrillStat,
): Promise<void> {
  await setDoc(
    doc(db, 'users', userId, GUIDES, guideId),
    { drills: { [exerciseId]: stat } },
    { merge: true },
  )
}

/** One game against Maia from a position of this sheet. The editor has no copy of these either. */
export async function saveExercisePractice(
  userId: string,
  guideId: string,
  played: PracticeGame,
): Promise<void> {
  await setDoc(
    doc(db, 'users', userId, GUIDES, guideId),
    { practice: { [String(played.at)]: played } },
    { merge: true },
  )
}

/**
 * The second pass's reading of the marked moves, merged in by ply.
 *
 * `merge` on a map field merges keys, so judging two more moves never clears the ones
 * already judged — the same reason the drill records are stored this way.
 */
export async function saveVerdicts(
  userId: string,
  gameId: string,
  verdicts: Record<string, MoveVerdict>,
): Promise<void> {
  if (Object.keys(verdicts).length === 0) return

  await patchGame(userId, gameId, { verdicts })
}

/**
 * Throwing out a reading you disagree with.
 *
 * Flagged rather than deleted: running the pass again must not hand you back something
 * you have already rejected, and the only way it can know is if the rejection is stored.
 */
export async function dismissVerdict(
  userId: string,
  gameId: string,
  ply: number,
  dismissed: boolean,
): Promise<void> {
  await patchGame(userId, gameId, { verdicts: { [String(ply)]: { dismissed } } })
}

/* --------------------------------------------------------------- openings */

/**
 * Saved opening lines. They live under the `patterns` collection id because that is
 * what they were called when they were written, and moving a user's documents to free
 * the word for the thematic patterns would be a migration with real downside and no
 * visible gain. The code says opening; only the id remembers.
 */

export async function getOpenings(
  userId: string,
  options?: LiveReadOptions<OpeningLine[]>,
): Promise<OpeningLine[]> {
  const read = async (from?: ReadOptions) =>
    // the one place a stored line becomes the shape the rest of the code expects
    (await readStamped(userId, 'patterns', orderBy('name'), from)).docs.map(d =>
      normalizeOpening({ ...d.data(), id: d.id } as OpeningLine),
    )
  const openings = await read(options)
  if (options?.onFresh && !options.fresh) revalidate(openings, () => read({ fresh: true }), options.onFresh)
  return openings
}

export async function saveOpening(userId: string, opening: NewOpeningLine): Promise<string> {
  const ref = collection(db, 'users', userId, 'patterns')
  const docRef = await addDoc(ref, {
    ...openingBody(opening),
    createdAt: serverTimestamp(),
    ...stamp(),
  })
  return docRef.id
}

export async function updateOpening(
  userId: string,
  openingId: string,
  opening: NewOpeningLine,
): Promise<void> {
  /*
    An update merges, and the form sends only the line itself — name, PGN, moves, colour.
    So editing a line leaves whatever study is written on it exactly where it was, which
    is the behaviour we want and the one worth saying out loud, because the alternative
    is a page that silently eats everything you wrote the first time you fix a typo.
  */
  await updateDoc(doc(db, 'users', userId, 'patterns', openingId), {
    ...openingBody(opening),
    // an update merges, so a line whose last other way in was removed has to be told so
    alts: opening.alts && opening.alts.length > 0 ? opening.alts : deleteField(),
    tags: opening.tags && opening.tags.length > 0 ? opening.tags : deleteField(),
    family: deleteField(),
    updatedAt: Date.now(),
    ...stamp(),
  })
}


export async function deleteOpening(userId: string, openingId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, 'patterns', openingId))
}

/* ------------------------------------------------------------- repertoire */

/** What you have prepared move by move, a document a colour. See `lib/repertoire.ts`. */
const REPERTOIRES = 'repertoires'

export async function getRepertoire(userId: string, options?: LiveReadOptions<Repertoire>): Promise<Repertoire> {
  return readLive(
    query(collection(db, 'users', userId, REPERTOIRES)),
    snapshot => {
      const of = (color: Color) => unpackBook(snapshot.docs.find(d => d.id === color)?.data().book)
      return { white: of('white'), black: of('black') }
    },
    options,
    true,
  )
}

/**
 * Changes one colour's book and returns it. The edit is made to the server's copy and not to
 * the one on screen, or a laptop left open would write over the lines added on a phone.
 */
export async function editRepertoire(userId: string, color: Color, edit: (book: Book) => Book): Promise<Book> {
  const ref = doc(db, 'users', userId, REPERTOIRES, color)
  const book = await runTransaction(db, async transaction => {
    const next = edit(unpackBook((await transaction.get(ref)).data()?.book))
    transaction.set(ref, { book: packBook(next), updatedAt: Date.now() })
    return next
  })
  // a transaction leaves this device's copy as it was, and the other pages read that one first
  await getDoc(ref).catch(() => {})
  return book
}

/**
 * Your answers about the repertoire, a document a colour: `drills` by position, and `days`
 * with how many were given each chess day. Apart from the book, which is rewritten whole by
 * every edit.
 */
const REPERTOIRE_PRACTICE = 'repertoirePractice'

export async function getOpeningPractice(userId: string): Promise<OpeningPractice> {
  const found = await readDocs(query(collection(db, 'users', userId, REPERTOIRE_PRACTICE)), { fresh: true })
  const out: OpeningPractice = { drills: { white: {}, black: {} }, days: {} }
  for (const entry of found.docs) {
    const { drills, days } = entry.data() as { drills?: Record<string, DrillStat>; days?: Record<string, number> }
    if (entry.id === 'white' || entry.id === 'black') out.drills[entry.id] = drills ?? {}
    for (const [day, count] of Object.entries(days ?? {})) out.days[day] = (out.days[day] ?? 0) + count
  }
  return out
}

/** One answer. `merge` keeps the other positions, and the count is the server's, so two devices add up. */
export async function saveOpeningAnswer(
  userId: string,
  color: Color,
  position: string,
  stat: DrillStat,
  day: string,
): Promise<void> {
  await setDoc(
    doc(db, 'users', userId, REPERTOIRE_PRACTICE, color),
    { drills: { [position]: stat }, days: { [day]: increment(1) } },
    { merge: true },
  )
}

/** How many opening moves a day you mean to answer, or null where you have not said. */
export async function getOpeningGoal(userId: string): Promise<number | null> {
  const goal = (await getProfileDoc(userId, { fresh: true }))?.openingGoal
  return typeof goal === 'number' && goal > 0 ? goal : null
}

export async function saveOpeningGoal(userId: string, goal: number | null): Promise<void> {
  await setDoc(doc(db, 'users', userId), { openingGoal: goal }, { merge: true })
}

/* --------------------------------------------------------- thematic patterns */

/**
 * The written-up patterns. `patterns` as a collection id belongs to the saved opening
 * lines, which held it first, so these live under `thematicPatterns` — the name a
 * reader is least likely to confuse with the other one.
 */
const PATTERNS = 'thematicPatterns'

/**
 * The written-up patterns, from the server by default — the plans argument, and for
 * the same two reasons. There are a handful of them, not a thousand, so a fresh read
 * costs almost nothing; and they are written on one device and read on another, which
 * is exactly where a cache-first read shows you what *this* device last saw.
 *
 * It bit in practice: a browser whose cache held one of four patterns showed one
 * pattern, and the one it showed was a version from before its comments were written.
 * `readDocs` trusts any cache that is not empty, so a partial one is indistinguishable
 * from a complete one.
 */
export async function getPatterns(
  userId: string,
  options?: LiveReadOptions<PatternRecord[]>,
): Promise<PatternRecord[]> {
  const ref = collection(db, 'users', userId, PATTERNS)
  return readLive(
    query(ref, orderBy('name')),
    // the one place a stored pattern becomes the shape the rest of the code expects
    snapshot => snapshot.docs.map(d => normalizePattern({ ...d.data(), id: d.id } as PatternRecord)),
    options,
    true,
  )
}

export async function savePattern(userId: string, pattern: NewPattern): Promise<string> {
  const ref = collection(db, 'users', userId, PATTERNS)
  const docRef = await addDoc(ref, patternBody(pattern))
  return docRef.id
}

/**
 * One answered card, keyed by the point it belongs to.
 *
 * `merge` on a map field merges keys, so answering one boundary never clears what you
 * have done on the rest — the same reason `drills` and `verdicts` on a game are maps
 * rather than arrays. Keying by the point's id rather than its place in the list is what
 * makes a record survive the list being reordered, which is the whole reason a point has
 * an id at all.
 */
export async function savePatternDrill(
  userId: string,
  patternId: string,
  pointId: string,
  stat: PatternDrillStat,
): Promise<void> {
  await setDoc(
    doc(db, 'users', userId, PATTERNS, patternId),
    { drills: { [pointId]: stat } },
    { merge: true },
  )
}

/** Whether Internalise leaves a pattern out. The one field, so the rest of the write-up is not touched. */
export async function setPatternDrillOff(userId: string, patternId: string, off: boolean): Promise<void> {
  await updateDoc(doc(db, 'users', userId, PATTERNS, patternId), { drillOff: off ? true : deleteField() })
}

/** A finished game against a bot from one of a pattern's positions, kept on the pattern. */
export async function savePatternPractice(
  userId: string,
  patternId: string,
  played: PracticeGame,
): Promise<void> {
  await setDoc(
    doc(db, 'users', userId, PATTERNS, patternId),
    { practice: { [String(played.at)]: played } },
    { merge: true },
  )
}

/**
 * Which openings a pattern names, written from the opening's side.
 *
 * The link has always lived on the pattern — `openingIds` — and the pattern form has
 * always been able to set it. The study page is the other end of the same link, and it
 * must not become a second place that stores it: a study holding its own list of
 * patterns would be two answers to one question, which is the thing this page exists to
 * avoid.
 *
 * So it writes the pattern, and only this field. Not `updatePattern`, which takes a whole
 * body and clears every optional field the body did not set — handing it a copy read when
 * the page loaded would quietly drop whatever had been written to that pattern since. An
 * array field is replaced wholesale by an update, which is what is wanted here and is the
 * same bargain `saveTagGroups` states.
 */
export async function setPatternOpenings(
  userId: string,
  patternId: string,
  openingIds: string[],
): Promise<void> {
  await updateDoc(doc(db, 'users', userId, PATTERNS, patternId), { openingIds })
}

export async function updatePattern(
  userId: string,
  patternId: string,
  pattern: NewPattern,
): Promise<void> {
  /*
    `main` is deleted rather than left alone. An update merges, so a field nobody writes
    any more simply stays in the document — and `normalizePattern` would keep putting it
    back at the front of the examples, so the line you just reordered or removed would
    reappear on the next read.

    Every optional field needs the same treatment, for the same reason: a tactic re-filed
    as an endgame stops writing its motif, and a merge would leave the old one sitting
    there to be read back the moment it is a tactic again.
  */
  const body = patternBody(pattern)
  const cleared = Object.fromEntries(
    [
      ...PATTERN_OPTIONAL_FIELDS.filter(field => body[field] === undefined),
      ...PATTERN_RETIRED_FIELDS,
    ].map(field => [field, deleteField()]),
  )

  await updateDoc(doc(db, 'users', userId, PATTERNS, patternId), { ...body, ...cleared })
}

export async function deletePattern(userId: string, patternId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, PATTERNS, patternId))
}

/* ------------------------------------------------------------------ study plans */

const PLANS = 'studyPlans'

/** A coach's sheet of positions, beside the plans it is practised under. */
const GUIDES = 'exerciseGuides'

/**
 * Plans come from the server, not the cache, and they are the one collection that does.
 *
 * Everything else here is cache-first because Firestore bills per document and the games
 * collection is a thousand of them. A plan is the opposite on both counts: there are one
 * or two, and it is the thing you tick off on a phone during the day and open on a laptop
 * in the evening. Cache-first meant the laptop showed what the laptop last saw — four
 * blitz games ticked off on the phone, and an empty day on the desktop — because a write
 * from another device never reaches this one's cache. Two billed reads a visit is the
 * right price for a page that is wrong without them.
 */
/* --------------------------------------------------------- exercise guides */

/**
 * A sheet of exercises, read from the server for the plans reason.
 *
 * It is the same kind of document and the same kind of use: there are a handful, and you
 * work through one over days on whichever device is to hand — the diagram on a laptop,
 * a line you thought of on a phone. A cache-first read would show each device only what
 * that device last did.
 */
export async function getGuides(
  userId: string,
  options?: LiveReadOptions<ExerciseGuide[]>,
): Promise<ExerciseGuide[]> {
  const ref = collection(db, 'users', userId, GUIDES)
  return readLive(
    query(ref, orderBy('createdAt', 'desc')),
    snapshot => snapshot.docs.map(d => normalizeGuide({ ...d.data(), id: d.id } as ExerciseGuide)),
    options,
    true,
  )
}

export async function saveGuide(userId: string, guide: NewExerciseGuide): Promise<string> {
  const ref = collection(db, 'users', userId, GUIDES)
  const docRef = await addDoc(ref, { ...guide, updatedAt: Date.now() })
  return docRef.id
}

/**
 * The whole guide goes back on every change, like a plan: a sheet is a few kilobytes,
 * a write is a write whatever its size, and rewriting it removes every question about
 * two edits racing on one document.
 *
 * It **merges**, which is what keeps that true of the editor's fields only. `drills` is a
 * map written a key at a time by the drill, and the editor has no copy of it to put back
 * — a plain `setDoc` therefore erased everything you had learned on the sheet the next
 * time anything on it was saved. Merging costs nothing here: `guideBody` writes all of
 * its own fields on every save, and an array field is replaced wholesale rather than
 * merged, so removing an exercise still removes it.
 */
export async function updateGuide(
  userId: string,
  guideId: string,
  guide: NewExerciseGuide,
): Promise<void> {
  // stamped here so a save can neither forget it nor round-trip a stale one
  await setDoc(
    doc(db, 'users', userId, GUIDES, guideId),
    { ...guide, updatedAt: Date.now() },
    { merge: true },
  )
}

/**
 * The one field, on its own, because the list is where a sheet is starred.
 *
 * Deliberately not `updateGuide`, which takes a whole body: handing it a copy read when
 * the list loaded would write back whatever was in that copy and quietly drop anything
 * the sheet's own editor had saved since. The same reason `setPatternOpenings` exists.
 *
 * Unstarring **deletes** rather than writing false, so an unstarred sheet carries nothing
 * — the shape `guideBody` writes, and what `normalizeGuide` reads back as unstarred.
 */
export async function setGuideStarred(
  userId: string,
  guideId: string,
  starred: boolean,
): Promise<void> {
  await setDoc(
    doc(db, 'users', userId, GUIDES, guideId),
    { starred: starred ? true : deleteField(), updatedAt: Date.now() },
    { merge: true },
  )
}

export async function deleteGuide(userId: string, guideId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, GUIDES, guideId))
}

/* ------------------------------------------------------------ daily games */

/**
 * The games played slowly with the thinking written down, in their own collection.
 *
 * Not a field on a game document, because a game in progress has no finished move list
 * and an uploaded game's id is hashed from its moves — so there is nothing stable to
 * hang a log on until it is over. `gameId` joins the two once it has been brought in.
 *
 * Read from the server for the plans reason, which applies here at its strongest: this
 * is the thing you write on a laptop in the evening and check on a phone when their move
 * arrives, and there are a handful of them.
 */
const DAILY = 'dailyGames'

export async function getDailyGames(
  userId: string,
  options?: ReadOptions,
): Promise<DailyGame[]> {
  const ref = collection(db, 'users', userId, DAILY)
  const snapshot = await readDocs(query(ref, orderBy('createdAt', 'desc')), {
    fresh: true,
    ...options,
  })
  return snapshot.docs.map(d => normalizeDailyGame({ ...d.data(), id: d.id } as DailyGame))
}

export async function saveDailyGame(userId: string, game: NewDailyGame): Promise<string> {
  const ref = collection(db, 'users', userId, DAILY)
  const docRef = await addDoc(ref, { ...game, updatedAt: Date.now() })
  return docRef.id
}

/** The whole document goes back on every change, like a plan and a guide. */
export async function updateDailyGame(
  userId: string,
  gameId: string,
  game: NewDailyGame,
): Promise<void> {
  // stamped here so a save can neither forget it nor round-trip a stale one
  await setDoc(doc(db, 'users', userId, DAILY, gameId), { ...game, updatedAt: Date.now() })
}

export async function deleteDailyGame(userId: string, gameId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, DAILY, gameId))
}

export async function getPlans(userId: string, options?: ReadOptions): Promise<StudyPlan[]> {
  const ref = collection(db, 'users', userId, PLANS)
  const snapshot = await readDocs(query(ref, orderBy('startDate', 'desc')), {
    fresh: true,
    ...options,
  })
  // the one place a stored plan becomes the shape the rest of the code expects
  return snapshot.docs.map(d => normalizePlan({ ...d.data(), id: d.id } as StudyPlan))
}

export async function savePlan(userId: string, plan: NewStudyPlan): Promise<string> {
  const ref = collection(db, 'users', userId, PLANS)
  const docRef = await addDoc(ref, { ...plan, updatedAt: Date.now() })
  return docRef.id
}

/**
 * The whole plan goes back on every change — a checkbox, a note, a task added.
 * A plan is a few hundred bytes and a write is a write whatever its size, so rewriting
 * it costs the same as patching one field and removes every question about two edits
 * racing on the same document.
 */
export async function updatePlan(
  userId: string,
  planId: string,
  plan: NewStudyPlan,
): Promise<void> {
  // stamped here rather than by the caller: a timestamp nobody can forget to set, and
  // one that never travels in `planBody`, where it would be compared and written back
  await setDoc(doc(db, 'users', userId, PLANS, planId), { ...plan, updatedAt: Date.now() })
}

export async function deletePlan(userId: string, planId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, PLANS, planId))
}

/* ----------------------------------------------------------- rating history */

/**
 * Daily closing ratings, one document per year.
 *
 * A document per day would be a read per day on the dashboard, which is the cost model
 * this app is built around avoiding; a single document for all time would eventually
 * meet Firestore's 1MB ceiling. A year is a few thousand small entries and one read.
 */
const RATINGS = 'ratingHistory'

export async function getRatingHistory(
  userId: string,
  options?: ReadOptions,
): Promise<RatingHistory> {
  const ref = collection(db, 'users', userId, RATINGS)
  const snapshot = await readDocs(query(ref), options)

  return joinYears(
    snapshot.docs.map(d => ({ year: d.id, days: (d.data().days ?? {}) as RatingHistory })),
  )
}

/**
 * Writes only the days that changed from `previous`, one document per year. The write
 * merges, so a rating that is gone has to be deleted by name.
 */
export async function saveRatingHistory(
  userId: string,
  history: RatingHistory,
  previous: RatingHistory = {},
): Promise<void> {
  const years = new Map<string, DocumentData>()
  for (const day of new Set([...Object.keys(previous), ...Object.keys(history)])) {
    const now = history[day] ?? {}
    const before = previous[day] ?? {}
    const gone = Object.keys(before).filter(pool => !(pool in now))
    if (gone.length === 0 && !differs(now, before)) continue
    const value = history[day]
      ? { ...now, ...Object.fromEntries(gone.map(pool => [pool, deleteField()])) }
      : deleteField()
    years.set(yearOf(day), { ...years.get(yearOf(day)), [day]: value })
  }
  if (years.size === 0) return

  const batch = writeBatch(db)
  for (const [year, days] of years) {
    batch.set(doc(db, 'users', userId, RATINGS, year), { days }, { merge: true })
  }
  await batch.commit()
}

/* ------------------------------------------------------------------- studies */

/**
 * The studies. `studies` as a collection id is free — `patterns` belongs to the saved
 * opening lines, which held it first, and the written-up patterns are under
 * `thematicPatterns`.
 */
const STUDIES = 'studies'

/** The model games, which are reference material rather than anything you played. */
const MODELS = 'modelGames'

/**
 * The studies, from the server. The plans argument, and for the same two reasons: there
 * are a handful of them rather than a thousand, so a fresh read costs almost nothing, and
 * this is a document you write on a laptop and open on a phone — where a cache-first read
 * shows you whatever that device last saw.
 */
export async function getStudies(
  userId: string,
  options?: LiveReadOptions<StudyRecord[]>,
): Promise<StudyRecord[]> {
  const ref = collection(db, 'users', userId, STUDIES)
  return readLive(
    query(ref, orderBy('name')),
    snapshot =>
      snapshot.docs.map(d => normalizeStudyRecord({ ...d.data(), id: d.id } as StudyRecord)),
    options,
    true,
    // a study page opened on a cold device would otherwise say the study does not exist
    false,
  )
}

export async function saveStudyRecord(userId: string, study: NewStudyRecord): Promise<string> {
  const ref = collection(db, 'users', userId, STUDIES)
  const docRef = await addDoc(ref, { ...studyRecordBody(study), updatedAt: Date.now() })
  return docRef.id
}

/**
 * The whole document goes back on every change, like a plan and a guide: a study is a few
 * kilobytes, a write is a write whatever its size, and rewriting it removes every question
 * about two edits racing on one document.
 *
 * Returns when it was stamped, so the page can tell a draft written after this save from
 * one the save moved past.
 */
export async function updateStudyRecord(
  userId: string,
  studyId: string,
  study: NewStudyRecord,
): Promise<number> {
  // stamped here so a save can neither forget it nor round-trip a stale one
  const updatedAt = Date.now()
  await setDoc(doc(db, 'users', userId, STUDIES, studyId), {
    ...studyRecordBody(study),
    updatedAt,
  })
  return updatedAt
}

export async function deleteStudyRecord(userId: string, studyId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, STUDIES, studyId))
}

/* ------------------------------------------------------- tag vocabularies */

/**
 * A tag vocabulary off the user document, as groups. Every kind of tag is kept in the
 * same shape — groups of tags, ids that hold still and names that do not — so this one
 * read and `saveVocabulary` serve them all. The mistakes' list goes through the account
 * config, since the analysis reads it as a module value; the rest have no seed.
 *
 * Read **fresh** by default: a tag added on a phone and a study tagged with it on a
 * laptop must not disagree about whether the word exists.
 */
export async function getVocabulary(
  userId: string,
  kind: TagKind,
  options?: LiveReadOptions<TagGroup[]>,
): Promise<TagGroup[]> {
  if (kind === 'mistakes') {
    if (!options?.onFresh || options.fresh) return getTagGroups(userId, { fresh: options?.fresh ?? true })
    // the copy this tab or device already has, then the server's behind it
    const value = await getTagGroups(userId)
    revalidate(value, () => getTagGroups(userId, { fresh: true }), options.onFresh)
    return value
  }
  return readAccount(userId, data => normalizeTagGroups(data?.[TAG_KINDS[kind].field], []), options)
}

/** Something read off the user document: the device's copy first where the caller takes a second answer. */
async function readAccount<T>(
  userId: string,
  read: (data: Record<string, unknown> | null) => T,
  options?: LiveReadOptions<T>,
): Promise<T> {
  const onFresh = options?.onFresh
  if (onFresh && !options?.fresh) {
    try {
      const cached = await getDocFromCache(doc(db, 'users', userId))
      if (cached.exists()) {
        const value = read(cached.data())
        revalidate(value, async () => read(await getProfileDoc(userId, { fresh: true })), onFresh)
        return value
      }
    } catch {
      // not on the device yet — fall through to the server
    }
  }
  return read(await getProfileDoc(userId, { fresh: options?.fresh ?? true }))
}

/** A vocabulary's tags in the order its list was dragged into, for the screens that draw them flat. */
function flatVocabulary(
  userId: string,
  kind: Exclude<TagKind, 'mistakes'>,
  options?: LiveReadOptions<StudyTag[]>,
): Promise<StudyTag[]> {
  return readAccount(
    userId,
    data =>
      inTagOrder(
        flatTags(normalizeTagGroups(data?.[TAG_KINDS[kind].field], [])),
        (data?.tagOrder as Record<string, unknown> | undefined)?.[kind],
      ),
    options,
  )
}

/** The order the tags of a list were dragged into. Beside the groups, which a drag must not change. */
export async function saveTagOrder(
  userId: string,
  kind: 'studies' | 'patterns',
  tags: StudyTag[],
): Promise<void> {
  await setDoc(doc(db, 'users', userId), { tagOrder: { [kind]: tags.map(tag => tag.id) } }, { merge: true })
}

export const getStudyTags = (userId: string, options?: LiveReadOptions<StudyTag[]>) =>
  flatVocabulary(userId, 'studies', options)
export const getPatternTags = (userId: string, options?: LiveReadOptions<StudyTag[]>) =>
  flatVocabulary(userId, 'patterns', options)
export const getOpeningTags = (userId: string, options?: LiveReadOptions<StudyTag[]>) =>
  flatVocabulary(userId, 'openings', options)

/**
 * A vocabulary, written whole. An array field is replaced by a write rather than merged,
 * so a tag or group you removed actually goes; the `merge` keeps the rest of the document.
 */
export async function saveVocabulary(
  userId: string,
  kind: TagKind,
  groups: TagGroup[],
): Promise<TagGroup[]> {
  if (kind === 'mistakes') return saveTagGroups(userId, groups)
  const next = normalizeTagGroups(
    groups.map(group => ({
      ...group,
      name: group.name.trim(),
      tags: group.tags.map(tag => ({ ...tag, name: tag.name.trim() })),
    })),
    [],
  )
  await setDoc(doc(db, 'users', userId), { [TAG_KINDS[kind].field]: next }, { merge: true })
  return next
}

/** The filters you named. Read from the server, since the list is written back whole. */
export async function getSavedFilters(userId: string): Promise<SavedFilter[]> {
  return normalizeSavedFilters((await getProfileDoc(userId, { fresh: true }))?.savedFilters)
}

export async function saveSavedFilters(userId: string, savedFilters: SavedFilter[]): Promise<void> {
  await setDoc(doc(db, 'users', userId), { savedFilters }, { merge: true })
}

/** The saved filters, and the id of the one Home deals from. Null is Home's own. */
export async function getHomeFilters(userId: string): Promise<{ saved: SavedFilter[]; picked: string | null }> {
  const data = await getProfileDoc(userId, { fresh: true })
  return {
    saved: normalizeSavedFilters(data?.savedFilters),
    picked: typeof data?.homeFilter === 'string' ? data.homeFilter : null,
  }
}

export async function saveHomeFilter(userId: string, homeFilter: string | null): Promise<void> {
  await setDoc(doc(db, 'users', userId), { homeFilter }, { merge: true })
}

/**
 * Take tags off every document carrying them, in a collection whose documents hold a
 * `tags` list — studies, patterns, saved openings. Removing a word from a vocabulary has
 * to mean removing it, or the finder goes on offering it. Only `tags` is rewritten, and
 * only where it changes.
 */
export async function removeTagsFrom(
  userId: string,
  kind: Exclude<TagKind, 'mistakes'>,
  items: { id: string; tags?: string[] }[],
  tagIds: string[],
): Promise<number> {
  const collectionId = { studies: STUDIES, patterns: PATTERNS, openings: 'patterns', drills: DRILLS, players: PLAYERS }[kind]
  const affected = items.filter(item => item.tags?.some(tag => tagIds.includes(tag)))
  await Promise.all(
    affected.map(item =>
      setDoc(
        doc(db, 'users', userId, collectionId, item.id),
        {
          tags: (item.tags ?? []).filter(tag => !tagIds.includes(tag)),
          // a saved opening read by what changed has to be told it changed
          ...(kind === 'openings' ? stamp() : kind === 'studies' ? { updatedAt: Date.now() } : {}),
        },
        { merge: true },
      ),
    ),
  )
  return affected.length
}

/* --------------------------------------------------- study section templates */

/**
 * The sections a study can be composed of, as documents.
 *
 * Their own collection rather than a field on the account, for the reason the saved
 * openings are their own collection: there is one per section rather than one list, each
 * is edited on its own, and two devices writing two different sections must not overwrite
 * each other's. A section's title and hint are read at the point of display, so renaming
 * one renames it on every study already carrying it with nothing rewritten.
 */
const MOVE_STEPS = 'moveSteps'

/**
 * The steps of the move loop, in the order they are asked.
 *
 * `{ fresh: true }`, like the studies and the section templates: a step is written on one
 * device and read on another, and a cached copy of the loop would ask a question you have
 * just reworded. There are a handful of them, so a fresh read costs almost nothing.
 */
export async function getMoveSteps(
  userId: string,
  options?: ReadOptions,
): Promise<MoveStep[]> {
  const ref = collection(db, 'users', userId, MOVE_STEPS)
  const snapshot = await readDocs(query(ref, orderBy('order')), { fresh: true, ...options })
  return sortSteps(
    snapshot.docs
      .map(d => normalizeMoveStep({ ...d.data(), id: d.id }))
      .filter((step): step is MoveStep => step !== null),
  )
}

export async function saveMoveStep(userId: string, step: NewMoveStep): Promise<string> {
  const ref = collection(db, 'users', userId, MOVE_STEPS)
  const docRef = await addDoc(ref, { ...moveStepBody(step), updatedAt: Date.now() })
  return docRef.id
}

/**
 * The whole document goes back, like a section template: it is a few hundred bytes, and
 * rewriting it is what makes an option the kind no longer offers go away rather than sit
 * in the document to be read back — the trap a merge leaves.
 */
export async function updateMoveStep(
  userId: string,
  stepId: string,
  step: NewMoveStep,
): Promise<number> {
  const updatedAt = Date.now()
  await setDoc(doc(db, 'users', userId, MOVE_STEPS, stepId), {
    ...moveStepBody(step),
    updatedAt,
  })
  return updatedAt
}

export async function deleteMoveStep(userId: string, stepId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, MOVE_STEPS, stepId))
}

const SECTION_TEMPLATES = 'studySections'

/**
 * From the server, the studies reason: a handful of documents, written on a laptop and
 * opened on a phone, where a cache-first read shows whatever that device last saw.
 */
export async function getSectionTemplates(
  userId: string,
  options?: LiveReadOptions<StudySectionTemplate[]>,
): Promise<StudySectionTemplate[]> {
  const ref = collection(db, 'users', userId, SECTION_TEMPLATES)
  return readLive(
    query(ref, orderBy('createdAt')),
    snapshot =>
      snapshot.docs
        .map(d => normalizeSectionTemplate({ ...d.data(), id: d.id }))
        .filter((template): template is StudySectionTemplate => template !== null),
    options,
    true,
  )
}

export async function saveSectionTemplate(
  userId: string,
  template: NewStudySectionTemplate,
): Promise<string> {
  const ref = collection(db, 'users', userId, SECTION_TEMPLATES)
  const docRef = await addDoc(ref, { ...sectionTemplateBody(template), updatedAt: Date.now() })
  return docRef.id
}

/**
 * The whole document goes back, like a study and a plan: it is a few hundred bytes, a
 * write is a write whatever its size, and rewriting it removes every question about two
 * edits racing. Which also means an option a kind no longer offers goes away rather than
 * sitting in the document to be read back — the trap a merge leaves.
 */
export async function updateSectionTemplate(
  userId: string,
  templateId: string,
  template: NewStudySectionTemplate,
): Promise<number> {
  const updatedAt = Date.now()
  await setDoc(doc(db, 'users', userId, SECTION_TEMPLATES, templateId), {
    ...sectionTemplateBody(template),
    updatedAt,
  })
  return updatedAt
}

export async function deleteSectionTemplate(
  userId: string,
  templateId: string,
): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, SECTION_TEMPLATES, templateId))
}

/* --------------------------------------------------------------- model games */

/** Read from the server for the studies reason — there are a handful, written anywhere. */
export async function getModelGames(
  userId: string,
  options?: LiveReadOptions<ModelGame[]>,
): Promise<ModelGame[]> {
  const ref = collection(db, 'users', userId, MODELS)
  return readLive(
    query(ref, orderBy('createdAt', 'desc')),
    snapshot => snapshot.docs.map(d => normalizeModelGame({ ...d.data(), id: d.id } as ModelGame)),
    options,
    true,
  )
}

export async function saveModelGame(userId: string, game: NewModelGame): Promise<string> {
  const ref = collection(db, 'users', userId, MODELS)
  const docRef = await addDoc(ref, { ...modelGameBody(game), updatedAt: Date.now() })
  return docRef.id
}

/**
 * The whole document goes back, and it **merges** — which is not cosmetic.
 *
 * `drills` is a map the drill writes a key at a time and the editor has no copy of, so a
 * plain `setDoc` erased every record on a game the next time anything on it was saved.
 * The same bug `updateGuide` had, for the same reason. Merging costs nothing here:
 * `modelGameBody` writes all of its own fields every time, and an array field is replaced
 * wholesale rather than merged, so clearing the commentary still clears it.
 */
export async function updateModelGame(
  userId: string,
  gameId: string,
  game: NewModelGame,
): Promise<number> {
  const updatedAt = Date.now()
  await setDoc(
    doc(db, 'users', userId, MODELS, gameId),
    { ...modelGameBody(game), updatedAt },
    { merge: true },
  )
  return updatedAt
}

/**
 * One guess at one move of a model game, merged in by the move's own ply.
 *
 * The third map of this shape — `drills` on a game, on a guide and now here — and for the
 * third time the reason is that a run writes a key at a time: a game is forty moves and
 * each is answered on its own, so replacing the map would leave only the last one.
 */
export async function saveModelDrill(
  userId: string,
  gameId: string,
  ply: number,
  stat: DrillStat,
): Promise<void> {
  await setDoc(
    doc(db, 'users', userId, MODELS, gameId),
    { drills: { [String(ply)]: stat } },
    { merge: true },
  )
}

export async function deleteModelGame(userId: string, gameId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, MODELS, gameId))
}

/* -------------------------------------------------------------------- drills */

const DRILLS = 'drills'

/**
 * The positions to drill. The ones still marked on a pattern's examples, which is where a
 * drill used to be kept, are moved here first; once they are, there are none to find.
 */
export async function getDrills(
  userId: string,
  options?: LiveReadOptions<DrillPosition[]>,
): Promise<DrillPosition[]> {
  // what could not be moved is still on the patterns, and is tried again next time
  await moveOldDrills(userId).catch(() => {})
  return readLive(
    collection(db, 'users', userId, DRILLS),
    snapshot =>
      snapshot.docs
        .flatMap(d => normalizeDrill({ ...d.data(), id: d.id }) ?? [])
        .sort((a, b) => b.createdAt - a.createdAt),
    options,
    true,
  )
}

/**
 * Written before anything is taken off the patterns, so stopping half way loses nothing. A
 * position already among the drills keeps what you set there and gains the tries.
 */
async function moveOldDrills(userId: string): Promise<void> {
  const isMarked = (pattern: PatternRecord) => pattern.examples.some(line => line.drill)
  if (!(await getPatterns(userId, { fresh: false })).some(isMarked)) return
  // asked of the server too: a copy from before another device moved them would bring back ones deleted since
  const marked = (await getPatterns(userId)).filter(isMarked)
  if (marked.length === 0) return

  const old = drillsFromPatterns(marked)
  const [groups, from, there] = await Promise.all([
    getVocabulary(userId, 'drills'),
    getVocabulary(userId, 'patterns'),
    getDocs(collection(db, 'users', userId, DRILLS)),
  ])
  await saveVocabulary(userId, 'drills', withCopiedTags(groups, from, old.flatMap(drill => drill.tags)))
  const kept = new Set(there.docs.map(d => d.id))
  const batch = writeBatch(db)
  for (const drill of old) {
    batch.set(
      doc(db, 'users', userId, DRILLS, drill.id),
      { ...(kept.has(drill.id) ? {} : drillBody(drill)), practice: drill.practice ?? {} },
      { merge: true },
    )
  }
  await batch.commit()

  for (const { id } of marked) {
    const ref = doc(db, 'users', userId, PATTERNS, id)
    await runTransaction(db, async transaction => {
      const found = await transaction.get(ref)
      if (!found.exists()) return
      const { examples } = normalizePattern({ ...found.data(), id } as PatternRecord)
      transaction.update(ref, {
        examples: examples.map(line => lineBody({ ...line, drill: undefined, drillBot: undefined })),
        main: deleteField(),
        drill: deleteField(),
      })
    })
  }
}

/** One position, off this device when `cached`, or null when it is not among the drills. */
export async function getDrill(userId: string, id: string, cached = false): Promise<DrillPosition | null> {
  const ref = doc(db, 'users', userId, DRILLS, id)
  const found = await (cached ? getDocFromCache(ref) : getDoc(ref))
  return found.exists() ? normalizeDrill({ ...found.data(), id }) : null
}

/** Merges, so the tries, which the form has no say in, stay. */
export async function saveDrill(userId: string, drill: DrillPosition): Promise<void> {
  await setDoc(
    doc(db, 'users', userId, DRILLS, drill.id),
    { ...drillBody(drill), bot: drill.bot ?? deleteField() },
    { merge: true },
  )
}

export async function deleteDrill(userId: string, id: string): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, DRILLS, id))
}

/** One finished try, kept on the position. */
export async function saveDrillTry(userId: string, id: string, played: PracticeGame): Promise<void> {
  await setDoc(doc(db, 'users', userId, DRILLS, id), { practice: { [String(played.at)]: played } }, { merge: true })
}

/* ------------------------------------------------------------------- players */

const PLAYERS = 'players'

/** The players, from the server like the studies: written on one device, read on another. */
export async function getPlayers(
  userId: string,
  options?: LiveReadOptions<PlayerRecord[]>,
): Promise<PlayerRecord[]> {
  return readLive(
    query(collection(db, 'users', userId, PLAYERS), orderBy('name')),
    snapshot => snapshot.docs.map(d => normalizePlayer({ ...d.data(), id: d.id })),
    options,
    true,
    // a player's own page would otherwise say they do not exist
    false,
  )
}

/** One player as the server has them now, or null when they have been deleted. */
export async function getPlayer(userId: string, playerId: string): Promise<PlayerRecord | null> {
  const found = await getDoc(doc(db, 'users', userId, PLAYERS, playerId))
  return found.exists() ? normalizePlayer({ ...found.data(), id: found.id }) : null
}

export async function savePlayer(userId: string, player: NewPlayer): Promise<string> {
  const added = await addDoc(collection(db, 'users', userId, PLAYERS), playerBody(player))
  return added.id
}

/** Merges, so the record of what was fetched, which the form has no say in, stays. */
export async function updatePlayer(userId: string, playerId: string, player: NewPlayer): Promise<void> {
  await setDoc(doc(db, 'users', userId, PLAYERS, playerId), playerBody(player), { merge: true })
}

export async function deletePlayer(userId: string, player: PlayerRecord): Promise<void> {
  const ref = doc(db, 'users', userId, PLAYERS, player.id)
  const batch = writeBatch(db)
  for (let part = 0; part < (player.games?.parts ?? 0); part++) batch.delete(doc(ref, 'games', String(part)))
  batch.delete(ref)
  await batch.commit()
}

/** Parsed once a tab: the key carries when they were written, so a new fetch is a new entry. */
const playerGames = new Map<string, { at: number; games: FetchedGame[] }>()

/**
 * A player's fetched games. The device's copy when every part of it is from the write the
 * player's own document names, and the server's otherwise.
 */
export async function getPlayerGames(userId: string, player: PlayerRecord): Promise<FetchedGame[]> {
  if (!player.games) return []
  const { parts, at } = player.games
  const known = playerGames.get(player.id)
  if (known?.at === at) return known.games

  const texts = await Promise.all(
    Array.from({ length: parts }, async (_, part) => {
      const ref = doc(db, 'users', userId, PLAYERS, player.id, 'games', String(part))
      const cached = await getDocFromCache(ref).catch(() => null)
      const found = cached?.data()?.at === at ? cached : await getDoc(ref)
      return (found?.data()?.games as string | undefined) ?? '[]'
    }),
  )
  const games = unpackGames(texts)
  playerGames.set(player.id, { at, games })
  return games
}

/** Adds fetched games to the ones stored, with how far the fetch got, in one write. */
export async function savePlayerGames(
  userId: string,
  player: PlayerRecord,
  fetched: FetchedGame[],
  reach: SyncReach,
): Promise<PlayerRecord> {
  const stored = await getPlayerGames(userId, player)
  const { count, parts } = packGames([...stored, ...fetched])
  const games = { count, parts: parts.length, at: Date.now() }
  const ref = doc(db, 'users', userId, PLAYERS, player.id)
  const batch = writeBatch(db)
  parts.forEach((text, part) => batch.set(doc(ref, 'games', String(part)), { games: text, at: games.at }))
  // `update` fails on a player deleted meanwhile rather than bringing half of one back
  batch.update(ref, { games, reach: { ...player.reach, ...reach } })
  await batch.commit()
  return { ...player, games, reach: { ...player.reach, ...reach } }
}
