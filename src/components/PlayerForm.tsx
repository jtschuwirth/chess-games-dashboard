'use client'

import { useState } from 'react'
import FormDialog from '@/components/FormDialog'
import { Field, Label } from '@/components/Label'
import { errorText } from '@/components/PageShell'
import VocabularyChips from '@/components/VocabularyChips'
import { INPUT, TEXTAREA } from '@/components/ui'
import Segmented from '@/components/ui/Segmented'
import { getVocabulary, saveVocabulary } from '@/lib/firestore'
import { PLAYER_KIND_LABEL, parseAccounts } from '@/lib/players'
import { parseUsername } from '@/lib/providers/shared'
import { ensureTagsNamed, type Tag } from '@/lib/tags'
import type { NewPlayer, PlayerKind, ProviderSource } from '@/types/chess'

const usernames = (player: NewPlayer, source: ProviderSource) =>
  player.accounts.filter(account => account.source === source).map(account => account.username).join(', ')

/** Who somebody is and where they play. Mounted while it is open, so it always starts from `initial`. */
export default function PlayerForm({
  userId,
  initial,
  title,
  vocabulary,
  onSubmit,
  onClose,
}: {
  userId: string
  initial: NewPlayer
  title: string
  vocabulary: Tag[]
  onSubmit: (player: NewPlayer) => Promise<void>
  onClose: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [lichess, setLichess] = useState(() => usernames(initial, 'lichess'))
  const [chesscom, setChesscom] = useState(() => usernames(initial, 'chesscom'))
  const [aliases, setAliases] = useState(() => initial.aliases.join('; '))
  const [tournament, setTournament] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const patch = (changes: Partial<NewPlayer>) => setDraft(current => ({ ...current, ...changes }))

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      const accounts = [...parseAccounts('lichess', lichess), ...parseAccounts('chesscom', chesscom)]
      for (const { username } of accounts) {
        try {
          parseUsername(username)
        } catch {
          throw new Error(`"${username}" is not a username.`)
        }
      }
      let tags = draft.tags
      if (tournament.trim()) {
        const added = ensureTagsNamed(await getVocabulary(userId, 'players', { fresh: true }), [tournament], 'Tournaments')
        await saveVocabulary(userId, 'players', added.groups)
        tags = [...tags, ...added.ids]
      }
      await onSubmit({ ...draft, accounts, tags, aliases: aliases.split(';') })
      onClose()
    } catch (caught) {
      setError(errorText(caught, 'Could not save that player.'))
      setBusy(false)
    }
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      title={title}
      submit="Save player"
      busy={busy}
      disabled={draft.name.trim() === ''}
      error={error}
      width="36rem"
      onSubmit={submit}
    >
      <Segmented<PlayerKind>
        label="What they are to you"
        value={draft.kind}
        onChange={kind => patch({ kind })}
        options={(['opponent', 'strong'] as PlayerKind[]).map(value => ({ value, label: PLAYER_KIND_LABEL[value] }))}
      />
      <Field label="Name" hint="As a PGN would write it. Either order works.">
        <input data-autofocus className={INPUT} value={draft.name} onChange={event => patch({ name: event.target.value })} />
      </Field>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Lichess" hint="Username or link. Commas for several.">
          <input className={INPUT} value={lichess} onChange={event => setLichess(event.target.value)} autoCapitalize="off" spellCheck={false} />
        </Field>
        <Field label="Chess.com" hint="Username or link. Commas for several.">
          <input className={INPUT} value={chesscom} onChange={event => setChesscom(event.target.value)} autoCapitalize="off" spellCheck={false} />
        </Field>
      </div>
      <Field label="Other spellings" hint="Separated by a semicolon, like Keymer, V.; Keymer. Games under these names are matched to them.">
        <input className={INPUT} value={aliases} onChange={event => setAliases(event.target.value)} />
      </Field>
      <div className="flex flex-col gap-2">
        <Label>Tournaments and tags</Label>
        <VocabularyChips kind="players" tags={draft.tags} vocabulary={vocabulary} onChange={tags => patch({ tags })} />
        <input
          className={INPUT}
          value={tournament}
          onChange={event => setTournament(event.target.value)}
          placeholder="A new tournament, added to the list"
          aria-label="A new tournament"
        />
      </div>
      <Field label="Notes">
        <textarea className={TEXTAREA} rows={4} value={draft.notes} onChange={event => patch({ notes: event.target.value })} />
      </Field>
    </FormDialog>
  )
}
