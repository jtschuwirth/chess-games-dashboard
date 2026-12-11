'use client'

import { useMemo, useState } from 'react'
import Chip from '@/components/Chip'
import { Spinner } from '@/components/PageShell'
import { formatTimeControl, timeControlsIn } from '@/lib/clocks'
import { updateUpload } from '@/lib/firestore'
import { formatDelta } from '@/lib/rating-change'
import { endingOf } from '@/lib/termination'
import { isUnnamed, uploadForm, uploadPatch, type UploadForm, type UploadPatch } from '@/lib/upload'
import type { GameRecord, GameResult } from '@/types/chess'

const RESULTS: { value: GameResult; label: string }[] = [
  { value: 'win', label: 'Win' },
  { value: 'draw', label: 'Draw' },
  { value: 'loss', label: 'Loss' },
]

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs uppercase tracking-wide text-zinc-500">{label}</span>
      <span className="text-sm text-zinc-200">{value}</span>
    </div>
  )
}

const missing = (text: string) => <span className="text-amber-400">{text}</span>

/**
 * The facts of a game you brought in, which only you can supply — a study chapter says
 * `?` for the player, nothing for the clock, and no PGN carries a federation's rating
 * change. Read as facts like a synced game's; **Edit** turns them into one form, and
 * nothing is written until Save, which writes them all at once. Cancel puts the form
 * back as the game stands.
 *
 * The moves and the side are not here: the analysis and the review are about your moves
 * in this game, and changing either would leave them describing a different one.
 */
export default function UploadDetails({
  userId,
  game,
  games,
  onSaved,
}: {
  userId: string
  game: GameRecord
  /** Every game, for the clocks you already play — offered as chips. */
  games: GameRecord[]
  onSaved: (patch: UploadPatch) => void
}) {
  const [form, setForm] = useState<UploadForm | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const controls = useMemo(() => timeControlsIn(games), [games])

  if (!form) {
    return (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Fact
            label="Played"
            value={`${new Date(game.playedAt).toLocaleDateString()}${game.round !== undefined ? ` · round ${game.round}` : ''}`}
          />
          <Fact
            label="Opponent"
            value={
              isUnnamed(game.opponent)
                ? missing('no name')
                : `${game.opponent}${game.opponentRating !== null ? ` (${game.opponentRating})` : ''}`
            }
          />
          <Fact
            label="Control"
            value={
              game.timeControl
                ? `${formatTimeControl(game.timeControl)} · ${game.timeClass}`
                : missing('no clock')
            }
          />
          <Fact
            label="Rating"
            value={
              <span className="tabular-nums">
                {game.userRating ?? '—'}
                {game.ratingChange !== undefined && ` (${formatDelta(game.ratingChange)})`}
              </span>
            }
          />
          <Fact label="Ended by" value={endingOf(game)} />
        </div>
        <div>
          <button
            onClick={() => setForm(uploadForm(game))}
            className="text-xs px-3 py-1 rounded-md border border-zinc-700 text-zinc-300 hover:border-zinc-500 hover:text-white transition-colors"
          >
            Edit
          </button>
        </div>
      </div>
    )
  }

  const checked = uploadPatch(game, form)
  const bad = new Set<keyof UploadForm>(checked.errors)
  const unchanged = JSON.stringify(form) === JSON.stringify(uploadForm(game))
  const set = (patch: Partial<UploadForm>) => setForm(current => current && { ...current, ...patch })

  const box = (key: keyof UploadForm, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input
      {...props}
      value={form[key]}
      onChange={event => set({ [key]: event.target.value })}
      className={`bg-zinc-950 border rounded-md px-2 py-1 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 ${
        bad.has(key) ? 'border-red-500/60' : 'border-zinc-800 focus:border-zinc-600'
      } ${props.className ?? ''}`}
    />
  )

  const field = (label: string, control: React.ReactNode, title?: string) => (
    <label className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-wide text-zinc-500" title={title}>
        {label}
      </span>
      {control}
    </label>
  )

  async function save() {
    if (!checked.patch) return
    setSaving(true)
    setError(null)
    try {
      await updateUpload(userId, game.id, checked.patch)
      onSaved(checked.patch)
      setForm(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 border border-zinc-800 rounded-lg p-4 bg-zinc-950/40">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {field('Date', box('date', { type: 'date' }))}
        {field('Round', box('round', { inputMode: 'numeric', placeholder: '—', className: 'w-20' }))}
        {field('Opponent', box('opponent', { placeholder: 'who was it?' }))}
        {field('Their rating', box('opponentRating', { inputMode: 'numeric', placeholder: '—', className: 'w-24' }))}
        {field('Your rating', box('userRating', { inputMode: 'numeric', placeholder: '—', className: 'w-24' }))}
        {field(
          'Rating change',
          box('ratingChange', { placeholder: '+8', className: 'w-24' }),
          'What this game did to your rating — +8, −12 — off the federation list',
        )}
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide text-zinc-500">Result</span>
        <div className="flex gap-2">
          {RESULTS.map(option => (
            <Chip key={option.value} active={form.result === option.value} onClick={() => set({ result: option.value })}>
              {option.label}
            </Chip>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide text-zinc-500" title="Minutes + seconds of increment">
          Control
        </span>
        <div className="flex gap-2 flex-wrap items-center">
          {controls.map(option => (
            <Chip
              key={option.key}
              active={form.clock === formatTimeControl(option.key)}
              onClick={() => set({ clock: formatTimeControl(option.key) })}
              title={`${option.games} of your games`}
            >
              {option.label}
            </Chip>
          ))}
          {box('clock', { placeholder: '30+30', className: 'w-24', 'aria-label': 'Control' })}
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <button
          onClick={save}
          disabled={saving || unchanged || checked.patch === null}
          className="px-4 py-1.5 text-sm font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Save
        </button>
        <button
          onClick={() => setForm(null)}
          disabled={saving}
          className="text-sm text-zinc-400 hover:text-zinc-200"
        >
          Cancel
        </button>
        {saving && <Spinner size="w-4 h-4" />}
        {bad.size > 0 && <span className="text-xs text-red-400">Check the boxes outlined in red.</span>}
        {error && <span className="text-xs text-red-400">{error}</span>}
      </div>
    </div>
  )
}
