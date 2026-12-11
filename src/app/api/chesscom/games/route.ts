import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'
import { fetchChessComGames } from '@/lib/providers/chesscom'
import { ProviderError, parseSyncParams } from '@/lib/providers/shared'

export async function GET(request: Request) {
  // signed in only, or the deployment is an open proxy spending its quota on strangers
  const who = await requireUser(request)
  if ('error' in who) return who.error

  try {
    const { username, max, timeClasses } = parseSyncParams(request.url)
    const { games, warnings } = await fetchChessComGames(username, max, timeClasses)
    return NextResponse.json({ games, warnings })
  } catch (error) {
    if (error instanceof ProviderError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('chess.com sync failed', error)
    return NextResponse.json({ error: 'Unexpected error talking to Chess.com.' }, { status: 502 })
  }
}
