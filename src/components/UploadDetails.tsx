'use client'

import { useMemo, useState } from 'react'
import Chip from '@/components/Chip'
import FilterRow from '@/components/FilterRow'
import { Label } from '@/components/Label'
import { INPUT } from '@/components/ui'
import Segmented from '@/components/ui/Segmented'
import { formatTimeControl, timeControlsIn } from '@/lib/clocks'
import { updateUpload } from '@/lib/firestore'
import { ratingListsIn } from '@/lib/ratings'
import { uploadForm, uploadPatch, type UploadForm, type UploadPatch } from '@/lib/upload'
import type { GameRecord, GameResult } from '@/types/chess'
import Button from '@/components/Button'

const RESULTS: { value: GameResult; label: string }[] = [
  { value: 'win', label: 'Win' },
  { value: 'draw', label: 'Draw' },
  { value: 'loss', label: 'Loss' },
]

/**
 * The facts of a game you brought in, which only you can supply — a study chapter says
 * `?` for the player, nothing for the clock, and no PGN carries a federation's rating
 * change. One form: nothing is written until Save, which writes them all at once.
 *
 * The moves and the side are not here: the analysis and the review are about your moves
 * in this game, and changing either would leave them describing a different one.
 */
export default function UploadDetails({
  userId,
  game,
  games,
  onSaved,
  onClose,
}: {
  userId: string
  game: GameRecord
  /** Every game, for the clocks you already play — offered as chips. */
  games: GameRecord[]
  onSaved: (patch: UploadPatch) => void
  onClose: () => void
}) {
  const [form, setForm] = useState<UploadForm>(() => uploadForm(game))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const controls = useMemo(() => timeControlsIn(games), [games])

  const lists = useMemo(() => ratingListsIn(games), [games])

  const checked = uploadPatch(game, form, lists)
  const bad = new Set<keyof UploadForm>(checked.errors)
  const unchanged = JSON.stringify(form) === JSON.stringify(uploadForm(game))
  const set = (patch: Partial<UploadForm>) => setForm(current => ({ ...current, ...patch }))

  const box = (key: keyof UploadForm, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input
      {...props}
      value={form[key]}
      onChange={event => set({ [key]: event.target.value })}
      aria-invalid={bad.has(key)}
      className={`${INPUT} ${bad.has(key) ? 'border-loss!' : ''} ${props.className ?? ''}`}
    />
  )

  const field = (label: string, control: React.ReactNode, hint?: string) => (
    <label className="flex flex-col gap-1.5">
      <Label hint={hint}>{label}</Label>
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
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="p-5 flex flex-col gap-5">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 items-start">
          {field('Date', box('date', { type: 'date' }))}
          {field('Round', box('round', { inputMode: 'numeric' }))}
          {field('Opponent', box('opponent', { placeholder: 'Their name' }))}
          {field('Their rating', box('opponentRating', { inputMode: 'numeric' }))}
          {field('Your rating', box('userRating', { inputMode: 'numeric' }))}
          {field('Rating change', box('ratingChange', { placeholder: '+8' }), 'Off the federation list')}
        </div>

        <FilterRow label="Result">
          <Segmented
            label="Result"
            options={RESULTS}
            value={form.result}
            onChange={result => set({ result })}
          />
        </FilterRow>

        <FilterRow label="Time control" title="Minutes and seconds of increment">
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
          {box('clock', { placeholder: '30+30', className: 'w-24!', 'aria-label': 'Another time control' })}
        </FilterRow>

        <FilterRow label="Rated on" title="The list your rating and its change belong to. Each list is counted on its own">
          {lists.map(list => (
            <Chip
              key={list}
              active={form.ratingList === list}
              onClick={() => set({ ratingList: form.ratingList === list ? '' : list })}
            >
              {list}
            </Chip>
          ))}
          {box('ratingList', { placeholder: 'Chile, USCF rapid', className: 'w-44!', maxLength: 40, 'aria-label': 'Another rating list' })}
        </FilterRow>

        {bad.size > 0 && <p className="text-sm text-loss">Check the boxes outlined in red.</p>}
        {error && <p className="text-sm text-loss">{error}</p>}
      </div>
      <div className="sticky bottom-0 flex items-center gap-2 px-5 py-3.5 bg-surface border-t border-line">
        <Button onClick={save} busy={saving} disabled={unchanged || checked.patch === null}>
          Save
        </Button>
        <Button kind="quiet" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
      </div>
    </>
  )
}
