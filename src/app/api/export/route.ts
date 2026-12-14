import { NextResponse } from 'next/server'
import { deny, requireUser } from '@/lib/api-auth'
import { getAdminDb } from '@/lib/firebase-admin'
import { buildExport } from '@/lib/export'
import { matchesCriteria } from '@/lib/game-filters'
import { readFilters } from '@/lib/dashboard-filters'
import { normalizeAnalysis } from '@/lib/analysis'
import { applySettings, normalizeSettings } from '@/lib/settings'
import { normalizeOpening } from '@/lib/opening'
import { applyTagGroups, normalizeTagGroups } from '@/lib/tags'
import type { GameRecord, OpeningLine, UserProfile } from '@/types/chess'

const DEFAULT_GAME_LIMIT = 200
const MAX_GAME_LIMIT = 2000

/**
 * Your own data, as JSON, for the accounts in `ADMIN_IDS`.
 *
 * Authenticated with the Firebase ID token of whoever is asking, and it returns that
 * account's data and no one else's. It used to be a shared `EXPORT_API_KEY` plus an
 * `EXPORT_UID` naming whose data to hand over, which is two things to configure, one
 * secret to leak, and a design that could only ever serve one person. A token is already
 * what the browser holds, so there is nothing new to manage and nothing to leak.
 *
 * It still needs the Admin SDK: the route runs outside any session, and Firestore rules
 * scope every document to its owner, so the client SDK could read nothing here. The uid
 * from the token is what makes that safe — the route reads one user's tree, the one that
 * asked.
 */
export async function GET(request: Request) {
  const who = await requireUser(request)
  if ('error' in who) return who.error

  // one call reads every game of the account, so signing in is not enough to make it
  const owners = (process.env.ADMIN_IDS ?? '').split(',').map(id => id.trim())
  if (!owners.includes(who.uid)) return deny('The export is not open to this account.', 403)

  const params = new URL(request.url).searchParams
  const limit = Number(params.get('limit') ?? DEFAULT_GAME_LIMIT)

  // the dashboard's own reader, so a link copied off the dashboard is the same slice here;
  // the opening it carries is ignored, since the export breaks down by every line
  const criteria = readFilters(params)

  const options = {
    includeGames: params.get('games') !== '0',
    includeMoves: params.get('moves') === '1',
    gameLimit: Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 0), MAX_GAME_LIMIT) : DEFAULT_GAME_LIMIT,
  }

  try {
    const db = getAdminDb()
    const userRef = db.collection('users').doc(who.uid)

    const [profileSnap, gamesSnap, openingsSnap] = await Promise.all([
      userRef.get(),
      userRef.collection('games').orderBy('playedAt', 'desc').get(),
      userRef.collection('patterns').get(),
    ])

    const data = profileSnap.data() ?? {}

    /*
     * The account's own vocabulary, before anything counts a tag.
     *
     * The export runs outside the browser, so the module value the client sets when it
     * reads this document was never set here — and without it every tag would be grouped
     * under whatever the app ships rather than under what this account calls things. The
     * document is already in hand, so it costs nothing.
     */
    applyTagGroups(normalizeTagGroups(data.tags))
    // and its analysis settings, for the same reason: the marks, the counts and the phases
    // are derived from them, as `getGames` derives them in the browser
    const thresholds = normalizeSettings(data.analysis)
    applySettings(thresholds)
    const profile: UserProfile = {
      chesscomUsername: data.chesscomUsername ?? null,
      lichessUsername: data.lichessUsername ?? null,
      lastSyncAt: data.lastSyncAt ?? null,
    }

    const now = new Date()
    const games = gamesSnap.docs
      .map(doc => {
        const game = { ...doc.data(), id: doc.id } as GameRecord
        return game.analysis
          ? { ...game, analysis: normalizeAnalysis(game.analysis, thresholds) }
          : game
      })
      .filter(game => matchesCriteria(game, criteria, now))
    // through the normaliser, like the client read: `keys` is derived there, and an
    // opening that arrives here as a bare cast matches nothing at all
    const openings = openingsSnap.docs.map(doc =>
      normalizeOpening({ ...doc.data(), id: doc.id } as OpeningLine),
    )

    return NextResponse.json({
      filters: criteria,
      ...buildExport(profile, games, openings, options),
    })
  } catch (error) {
    console.error('export failed', error)
    return deny(error instanceof Error ? error.message : 'Export failed.', 500)
  }
}
