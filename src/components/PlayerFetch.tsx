'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import Modal from '@/components/Modal'
import { SettingRow } from '@/components/Section'
import Segmented from '@/components/ui/Segmented'
import { Notice } from '@/components/ui/States'
import { PLAYER_GAMES, PLAYER_WAIT, classesOf, fetchPlayer } from '@/lib/player-fetch'
import type { SyncMode } from '@/lib/sync'
import { formatWait, secondsLeft, useSecondsLeft } from '@/lib/wait'
import { TIME_CLASSES, type PlayerRecord, type TimeClass } from '@/types/chess'

/** Bringing in the games of one player, or of everybody going to a tournament. */
export default function PlayerFetch({
  userId,
  players,
  onFetched,
  onClose,
}: {
  userId: string
  players: PlayerRecord[]
  onFetched: (player: PlayerRecord) => void
  onClose: () => void
}) {
  const [classes, setClasses] = useState<TimeClass[]>(() =>
    TIME_CLASSES.filter(one => players.some(player => classesOf(player).includes(one))),
  )
  const [mode, setMode] = useState<SyncMode>('new')
  /** Who is being read, or null when nothing is. */
  const [reading, setReading] = useState<string | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const [problems, setProblems] = useState<string[]>([])
  const wait = useSecondsLeft(PLAYER_WAIT)
  const linked = players.filter(player => player.accounts.length > 0)

  async function run() {
    setNotes([])
    setProblems([])
    for (const player of linked) {
      if (secondsLeft(PLAYER_WAIT) > 0) {
        setProblems(all => [...all, `Stopped before ${player.name}. Carry on when the wait is over.`])
        break
      }
      setReading(player.name)
      const found = await fetchPlayer(userId, player, classes, mode)
      if (found.player !== player) onFetched(found.player)
      setNotes(all => [...all, [`${player.name}: ${found.added} new.`, ...found.notes].join(' ')])
      if (found.problems.length > 0) setProblems(all => [...all, `${player.name}: ${found.problems.join(' ')}`])
    }
    setReading(null)
  }

  return (
    <Modal
      open
      // a fetch goes on in the background either way, so closing only hides what it says
      onClose={onClose}
      title={players.length === 1 ? `Games of ${players[0].name}` : `Games of ${linked.length} players`}
      width="38rem"
    >
      <SettingRow label="Which games" hint="New since last time, or further back">
        <Segmented<SyncMode>
          label="Which games"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'new', label: 'New games' },
            { value: 'older', label: 'Older games' },
          ]}
        />
      </SettingRow>
      <SettingRow label="Time controls" hint={`Up to ${PLAYER_GAMES} games an account at a time`}>
        {TIME_CLASSES.map(one => (
          <Chip
            key={one}
            active={classes.includes(one)}
            onClick={() => setClasses(all => (all.includes(one) ? all.filter(other => other !== one) : [...all, one]))}
          >
            <span className="first-letter:uppercase">{one}</span>
          </Chip>
        ))}
      </SettingRow>
      <SettingRow>
        <Button icon="sync" onClick={run} disabled={linked.length === 0 || classes.length === 0 || reading !== null || wait > 0}>
          {reading !== null ? 'Reading…' : wait > 0 ? `Again in ${formatWait(wait)}` : 'Get games'}
        </Button>
        <span className="text-sm text-ink-3">
          {reading !== null
            ? `${reading}. 500 games take about half a minute.`
            : linked.length < players.length
              ? `${players.length - linked.length} without an account.`
              : ''}
        </span>
      </SettingRow>
      {(notes.length > 0 || problems.length > 0) && (
        <div className="px-4 nav:px-5 pb-5 flex flex-col gap-2">
          {problems.length > 0 && <Notice tone="bad">{problems.map((text, i) => <div key={i}>{text}</div>)}</Notice>}
          {notes.length > 0 && <Notice tone="good">{notes.map((text, i) => <div key={i}>{text}</div>)}</Notice>}
        </div>
      )}
    </Modal>
  )
}
