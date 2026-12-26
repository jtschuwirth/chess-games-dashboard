'use client'

import { useEffect, useState } from 'react'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import FormDialog from '@/components/FormDialog'
import { Field } from '@/components/Label'
import { errorText } from '@/components/PageShell'
import { INPUT } from '@/components/ui'
import { getSavedFilters, saveSavedFilters } from '@/lib/firestore'
import { filterQuery, sameFilters, updatedQuery, type SavedFilter } from '@/lib/saved-filters'

/**
 * The filters you named, each one press away, and the way to keep the ones that are on now.
 * One you change after putting it on offers to be updated.
 */
export default function SavedFilters({
  userId,
  current,
  onApply,
  gamesOnly = false,
}: {
  userId: string
  /** What is on now, as the page writes it in its address. */
  current: string
  /** A saved query to put on, or null to take off the one that is on. */
  onApply: (query: string | null) => void
  /** On a page that only reads your games: no other training, and no practice record. */
  gamesOnly?: boolean
}) {
  const [saved, setSaved] = useState<SavedFilter[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** The last one that was on, which is the one a change since then would update. */
  const [last, setLast] = useState<string | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const [editing, setEditing] = useState<SavedFilter[] | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    getSavedFilters(userId).then(
      found => live && setSaved(found),
      caught => live && setError(errorText(caught, 'Your saved filters could not be read.')),
    )
    return () => {
      live = false
    }
  }, [userId])

  const ignore = gamesOnly ? ['record'] : []
  const narrowed = !sameFilters(current, '', [...ignore, 'drill'])
  const shown = (saved ?? []).filter(one => !gamesOnly || !new URLSearchParams(one.query).has('drill'))
  const on = narrowed ? shown.find(one => sameFilters(one.query, current, ignore)) : undefined
  if (on && on.id !== last) setLast(on.id)
  const changed = narrowed && !on ? shown.find(one => one.id === last) : undefined

  /** Written whole. True once it is kept, so a dialog only closes on work that was saved. */
  async function keep(next: SavedFilter[]): Promise<boolean> {
    setBusy(true)
    try {
      await saveSavedFilters(userId, next)
      setSaved(next)
      setError(null)
      return true
    } catch (caught) {
      setError(errorText(caught, 'That could not be saved.'))
      return false
    } finally {
      setBusy(false)
    }
  }

  // without the list, saving would write over the ones that could not be read
  if (!saved) return error ? <p className="text-sm text-loss">{error}</p> : null

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-sm font-medium text-ink">Saved filters</span>
      {shown.map(one => (
        <Chip key={one.id} active={one === on} onClick={() => onApply(one === on ? null : one.query)}>
          {one.name}
        </Chip>
      ))}
      {shown.length === 0 && !narrowed && (
        <span className="text-sm text-ink-3">None yet. Pick some filters and save them here to use again in one press.</span>
      )}
      {changed && (
        <Button
          kind="default"
          size="sm"
          busy={busy}
          onClick={() =>
            keep(saved.map(one => (one === changed ? { ...one, query: updatedQuery(current, one.query, ignore) } : one)))
          }
        >
          Update {changed.name}
        </Button>
      )}
      {narrowed && !on && (
        <Button kind="default" size="sm" icon="plus" onClick={() => setNaming('')}>
          {changed ? 'Save as new' : 'Save these filters'}
        </Button>
      )}
      {shown.length > 0 && (
        <Button kind="quiet" size="sm" icon="edit" onClick={() => setEditing(shown)}>
          Edit
        </Button>
      )}
      {error && naming === null && !editing && <span className="text-sm text-loss">{error}</span>}

      <FormDialog
        open={naming !== null}
        onClose={() => setNaming(null)}
        title="Save these filters"
        submit="Save"
        busy={busy}
        disabled={!naming?.trim()}
        error={error}
        onSubmit={async () => {
          const id = crypto.randomUUID()
          if (await keep([...saved, { id, name: naming!.trim(), query: filterQuery(current) }])) {
            setLast(id)
            setNaming(null)
          }
        }}
      >
        <Field label="Call it">
          <input
            data-autofocus
            autoComplete="off"
            value={naming ?? ''}
            onChange={event => setNaming(event.target.value)}
            placeholder="Sharp blunders to review"
            className={INPUT}
          />
        </Field>
      </FormDialog>

      <FormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit saved filters"
        submit="Save"
        busy={busy}
        disabled={editing?.some(one => !one.name.trim())}
        error={error}
        onSubmit={async () => {
          const left = new Map(editing!.map(one => [one.id, one.name.trim()]))
          const next = saved
            .filter(one => !shown.includes(one) || left.has(one.id))
            .map(one => ({ ...one, name: left.get(one.id) ?? one.name }))
          if (await keep(next)) setEditing(null)
        }}
      >
        {editing?.map(one => (
          <div key={one.id} className="flex items-center gap-2">
            <input
              aria-label="Name"
              value={one.name}
              onChange={event =>
                setEditing(list => list!.map(other => (other.id === one.id ? { ...other, name: event.target.value } : other)))
              }
              className={`${INPUT} flex-1 min-w-0`}
            />
            <Button
              kind="quiet"
              icon="trash"
              aria-label={`Delete ${one.name}`}
              title="Goes when you save"
              onClick={() => setEditing(list => list!.filter(other => other.id !== one.id))}
            />
          </div>
        ))}
        {editing?.length === 0 && <p className="text-sm">All of them go when you save.</p>}
        <p className="text-sm text-ink-3">To change what one filters, put it on, change the filters, then press Update.</p>
      </FormDialog>
    </div>
  )
}
