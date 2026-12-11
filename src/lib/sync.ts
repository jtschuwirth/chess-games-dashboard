import { auth } from './firebase'
import type { ProviderResponse, ProviderSource, TimeClass } from '@/types/chess'

const ENDPOINT: Record<ProviderSource, string> = {
  chesscom: '/api/chesscom/games',
  lichess: '/api/lichess/games',
}

export async function fetchProviderGames(
  source: ProviderSource,
  username: string,
  max: number,
  timeClasses: TimeClass[],
): Promise<ProviderResponse> {
  const params = new URLSearchParams({
    username,
    max: String(max),
    timeClasses: timeClasses.join(','),
  })

  const token = await auth.currentUser?.getIdToken()
  const response = await fetch(`${ENDPOINT[source]}?${params}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  })
  const body = await response.json()

  if (!response.ok) {
    throw new Error(body?.error ?? `Sync failed (${response.status}).`)
  }

  return body as ProviderResponse
}
