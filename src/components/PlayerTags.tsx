'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Tag from '@/components/ui/Tag'
import { getPlayers } from '@/lib/firestore'
import { withFrom } from '@/lib/nav'
import { isAgainst, sideInModel } from '@/lib/players'
import type { GameRecord, ModelGame, PlayerRecord } from '@/types/chess'

/** The players you keep who are in this game, each a press from their page. */
export default function PlayerTags({
  userId,
  game,
  model,
  from,
}: {
  userId: string
  game?: GameRecord
  model?: ModelGame
  /** This page, for the way back. */
  from: string
}) {
  const [players, setPlayers] = useState<PlayerRecord[]>([])
  useEffect(() => {
    let live = true
    const show = (found: PlayerRecord[]) => live && setPlayers(found)
    getPlayers(userId, { onFresh: show }).then(show).catch(() => {})
    return () => {
      live = false
    }
  }, [userId])

  return players
    .filter(player => (game && isAgainst(player, game)) || (model && sideInModel(player, model)))
    .map(player => (
      <Link key={player.id} href={withFrom(`/players/${player.id}`, from)} title={`What you have on ${player.name}`} className="hover:underline">
        <Tag tone="you" icon="people">
          {player.name}
        </Tag>
      </Link>
    ))
}
