'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Board from '@/components/Board'
import Button from '@/components/Button'
import ConfirmDelete from '@/components/ConfirmDelete'
import FormDialog from '@/components/FormDialog'
import { Caption, Field } from '@/components/Label'
import Modal from '@/components/Modal'
import { errorText } from '@/components/PageShell'
import VocabularyChips from '@/components/VocabularyChips'
import { INPUT, LINK, TEXTAREA } from '@/components/ui'
import Segmented from '@/components/ui/Segmented'
import { Notice, Skeleton } from '@/components/ui/States'
import { ENGINE_DEPTH } from '@/lib/analysis'
import { STANDING_LABEL, standingOf } from '@/lib/bands'
import { playLabel, sideToMove } from '@/lib/board'
import { drillId, originLink } from '@/lib/drill-position'
import { search } from '@/lib/engine'
import { deleteDrill, getDrill, getVocabulary, saveDrill, saveVocabulary } from '@/lib/firestore'
import { MAIA_MAX } from '@/lib/maia'
import { START_FEN } from '@/lib/movetree'
import { fenIsValid } from '@/lib/pattern'
import { fitsGoal, positionAfter } from '@/lib/practice'
import { ensureTagsNamed, flatTags, type TagGroup } from '@/lib/tags'
import { COLOR_LABEL, type Color, type DrillGoal, type DrillOrigin, type DrillPosition } from '@/types/chess'

/** A position being put forward for the drills, before anything is said about it. */
export interface DrillOffer {
  /** Absent for one to be pasted in. */
  fen?: string
  before?: string[]
  color?: Color
  name: string
  origin: DrillOrigin
  /** What it is tagged with where it is from, by name: any the drills also have are put on. */
  tagNames?: string[]
}

/**
 * Adds a position to the drills, or changes the one already there. The position names itself,
 * so offering one twice opens the first.
 */
export default function DrillDialog({
  userId,
  offer,
  onClose,
  onChanged,
}: {
  userId: string
  /** Null when the dialog is shut. */
  offer: DrillOffer | null
  onClose: () => void
  /** What is there now under this id, or null once it is taken out. */
  onChanged: (id: string, drill: DrillPosition | null) => void
}) {
  const [loaded, setLoaded] = useState<{ offer: DrillOffer; drill: DrillPosition | null; groups: TagGroup[] } | null>(null)
  const [failed, setFailed] = useState<{ offer: DrillOffer; error: string } | null>(null)

  useEffect(() => {
    if (!offer) return
    let live = true
    Promise.all([offer.fen ? getDrill(userId, drillId(offer.fen)) : null, getVocabulary(userId, 'drills')])
      .then(([drill, groups]) => live && setLoaded({ offer, drill, groups }))
      .catch(caught => live && setFailed({ offer, error: errorText(caught, 'Could not read your drills.') }))
    return () => {
      live = false
    }
  }, [userId, offer])

  const ready = offer && loaded?.offer === offer ? loaded : null
  if (ready) {
    return <DrillForm userId={userId} {...ready} onClose={onClose} onChanged={onChanged} />
  }
  return (
    <Modal open={offer !== null} onClose={onClose} title="Add to drills" width="34rem">
      <div className="p-5">
        {failed && failed.offer === offer ? <Notice tone="bad">{failed.error}</Notice> : <Skeleton rows={4} />}
      </div>
    </Modal>
  )
}

function DrillForm({
  userId,
  offer,
  drill,
  groups: loadedGroups,
  onClose,
  onChanged,
}: {
  userId: string
  offer: DrillOffer
  drill: DrillPosition | null
  groups: TagGroup[]
  onClose: () => void
  onChanged: (id: string, drill: DrillPosition | null) => void
}) {
  const [pasted, setPasted] = useState('')
  const [name, setName] = useState(drill?.name ?? offer.name)
  const [picked, setPicked] = useState<{ color?: Color; goal?: DrillGoal }>({ color: drill?.color, goal: drill?.goal })
  const [bot, setBot] = useState<DrillPosition['bot']>(drill?.bot)
  const [groups, setGroups] = useState(loadedGroups)
  const [tags, setTags] = useState<string[]>(() => {
    if (drill) return drill.tags
    const names = new Set(offer.tagNames?.map(one => one.trim().toLowerCase()))
    return flatTags(loadedGroups).filter(tag => names.has(tag.name.trim().toLowerCase())).map(tag => tag.id)
  })
  const [newTag, setNewTag] = useState('')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const typed = pasted.trim()
  const reads = typed.length > 0 && fenIsValid(typed)
  const place = offer.fen
    ? { fen: drill?.fen ?? offer.fen, before: drill?.before ?? offer.before ?? [], over: false }
    : reads
      ? positionAfter(typed, [])
      : null
  const fen = place?.fen

  /** What the engine makes of it for White, which is where the goal starts from. */
  const [reading, setReading] = useState<{ fen: string; white: number } | null>(null)
  useEffect(() => {
    if (!fen || place?.over) return
    const job = search(fen, ENGINE_DEPTH)
    job.promise
      .then(found => {
        const cp = found.moves[0]?.cp
        if (cp !== undefined) setReading({ fen, white: sideToMove(fen) === 'white' ? cp : -cp })
      })
      .catch(() => {})
    return () => job.cancel()
  }, [fen, place?.over])

  const color = picked.color ?? offer.color ?? (fen ? sideToMove(fen) : 'white')
  const read = reading?.fen === fen ? reading : null
  const standing = read && standingOf(color === 'white' ? read.white : -read.white)
  const goal = picked.goal ?? (standing && !fitsGoal('win', standing) ? 'draw' : 'win')
  const link = originLink(drill?.origin ?? offer.origin)

  async function addTag() {
    const word = newTag.trim()
    if (!word || adding) return
    setAdding(true)
    try {
      const { groups: next, ids } = ensureTagsNamed(await getVocabulary(userId, 'drills'), [word], 'Tags')
      setGroups(await saveVocabulary(userId, 'drills', next))
      setTags(now => [...new Set([...now, ...ids])])
      setNewTag('')
      setError(null)
    } catch (caught) {
      setError(errorText(caught, 'Could not add that tag.'))
    } finally {
      setAdding(false)
    }
  }

  async function save() {
    if (!place) return
    setBusy(true)
    try {
      const id = drill?.id ?? drillId(place.fen)
      // a pasted position may be one you already have, whose own words must not be written over
      if (!offer.fen && (await getDrill(userId, id))) {
        setError('This position is already in your drills.')
        return
      }
      const next: DrillPosition = {
        id,
        name,
        fen: place.fen,
        before: place.before,
        color,
        goal,
        ...(bot && { bot }),
        tags,
        origin: drill?.origin ?? offer.origin,
        ...(drill?.practice && { practice: drill.practice }),
        createdAt: drill?.createdAt ?? Date.now(),
      }
      await saveDrill(userId, next)
      onChanged(id, next)
      onClose()
    } catch (caught) {
      setError(errorText(caught, 'Could not save that position.'))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!drill) return
    setBusy(true)
    try {
      await deleteDrill(userId, drill.id)
      onChanged(drill.id, null)
      onClose()
    } catch (caught) {
      setError(errorText(caught, 'Could not remove that position.'))
      setBusy(false)
    }
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      title={drill ? 'Edit drill' : 'Add to drills'}
      submit={drill ? 'Save' : 'Add to drills'}
      width="44rem"
      busy={busy}
      disabled={!place || place.over}
      error={error}
      onSubmit={save}
    >
      <div className="grid sm:grid-cols-[15rem_minmax(0,1fr)] gap-5 items-start">
        <div className="flex flex-col gap-2 w-full max-w-[15rem] mx-auto">
          <Board fen={fen ?? START_FEN} orientation={color} />
          {fen && <p className="text-sm text-ink-3">{playLabel(sideToMove(fen))}</p>}
          {link && (
            <Link href={link.href} target="_blank" className={LINK}>
              {link.label}
            </Link>
          )}
        </div>

        <div className="flex flex-col gap-4 min-w-0">
          {!offer.fen && (
            <Field
              label="Position"
              error={
                typed && !reads
                  ? 'That FEN will not read. Check the position.'
                  : place?.over
                    ? 'The game is over in this position.'
                    : null
              }
              hint={
                <>
                  Paste a FEN. You can set the board up on{' '}
                  <a href="https://lichess.org/editor" target="_blank" rel="noreferrer" className={LINK}>
                    Lichess
                  </a>{' '}
                  and copy it from there.
                </>
              }
            >
              <textarea
                data-autofocus
                value={pasted}
                onChange={event => setPasted(event.target.value)}
                rows={2}
                className={TEXTAREA}
              />
            </Field>
          )}
          <Field label="Name">
            <input
              value={name}
              onChange={event => setName(event.target.value)}
              placeholder="Rook ending from the club rapid"
              className={INPUT}
            />
          </Field>
          <div className="flex gap-x-6 gap-y-4 flex-wrap">
            <div className="flex flex-col gap-1.5">
              <Caption>You play</Caption>
              <Segmented<Color>
                label="You play"
                options={(['white', 'black'] as const).map(value => ({ value, label: COLOR_LABEL[value] }))}
                value={color}
                onChange={next => setPicked(now => ({ ...now, color: next }))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Caption>Play for</Caption>
              <Segmented<DrillGoal>
                label="Play for"
                options={[
                  { value: 'win', label: 'A win' },
                  { value: 'draw', label: 'A draw' },
                ]}
                value={goal}
                onChange={next => setPicked(now => ({ ...now, goal: next }))}
              />
            </div>
          </div>
          {standing && (
            <p className={`text-sm ${fitsGoal(goal, standing) ? 'text-ink-3' : 'text-mistake'}`}>
              The engine calls this {STANDING_LABEL[standing]} for {COLOR_LABEL[color]}.
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <Caption>Against</Caption>
            <Segmented<'maia' | undefined>
              label="Against"
              options={[
                { value: undefined, label: 'Stockfish' },
                { value: 'maia', label: `Maia ${MAIA_MAX}` },
              ]}
              value={bot}
              onChange={setBot}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Caption>Tags</Caption>
            <VocabularyChips tags={tags} vocabulary={flatTags(groups)} kind="drills" onChange={setTags} />
            <div className="flex gap-2">
              <input
                value={newTag}
                onChange={event => setNewTag(event.target.value)}
                onKeyDown={event => {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  addTag()
                }}
                placeholder="New tag, like Rook endings"
                aria-label="New tag"
                className={`${INPUT} min-w-0 flex-1`}
              />
              <Button kind="default" onClick={addTag} busy={adding} disabled={!newTag.trim()}>
                Add tag
              </Button>
            </div>
          </div>
          {drill && (
            <ConfirmDelete
              label="Remove from drills"
              ask={`Remove ${drill.name}?`}
              warning="Its record and your tries go with it. Where it came from is not touched."
              confirm="Remove"
              disabled={busy}
              onConfirm={remove}
              className="self-start"
            />
          )}
        </div>
      </div>
    </FormDialog>
  )
}
