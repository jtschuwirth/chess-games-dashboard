'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import AnalysisSettingsPanel from '@/components/AnalysisSettingsPanel'
import Button from '@/components/Button'
import GameShapePanel from '@/components/GameShapePanel'
import ImportedGames from '@/components/ImportedGames'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import Panel, { SettingRow } from '@/components/Section'
import SyncPanel from '@/components/SyncPanel'
import TagGroupsPanel from '@/components/TagGroupsPanel'
import { INPUT } from '@/components/ui'
import Segmented from '@/components/ui/Segmented'
import { Notice, Skeleton } from '@/components/ui/States'
import Tabs from '@/components/ui/Tabs'
import { signOut } from '@/lib/auth'
import { auth } from '@/lib/firebase'
import { getProfile, getSettings, saveProfile } from '@/lib/firestore'
import type { AnalysisSettings } from '@/lib/settings'
import { TAG_SOURCES } from '@/lib/tag-sources'
import { TAG_KINDS, isTagKind, type TagKind } from '@/lib/tags'
import { VERSION } from '@/lib/version'
import type { UserProfile } from '@/types/chess'

const TABS = [
  { value: 'accounts', label: 'Accounts' },
  { value: 'import', label: 'Import games' },
  { value: 'analysis', label: 'Analysis' },
  { value: 'tags', label: 'Tags' },
] as const
type Tab = (typeof TABS)[number]['value']

function Accounts({ userId }: { userId: string }) {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [chesscom, setChesscom] = useState('')
  const [lichess, setLichess] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    () =>
      getProfile(userId)
        .then(loaded => {
          setProfile(loaded)
          setChesscom(loaded.chesscomUsername ?? '')
          setLichess(loaded.lichessUsername ?? '')
          setError(null)
        })
        .catch(caught => setError(errorText(caught, 'Could not load your account.'))),
    [userId],
  )

  useEffect(() => {
    load()
  }, [load])

  async function save() {
    setSaving(true)
    setSaved(false)
    setError(null)
    const names = {
      chesscomUsername: chesscom.trim() || null,
      lichessUsername: lichess.trim() || null,
    }
    try {
      await saveProfile(userId, names)
      setProfile(current => current && { ...current, ...names })
      setSaved(true)
    } catch (caught) {
      setError(errorText(caught, 'Could not save your usernames.'))
    } finally {
      setSaving(false)
    }
  }

  if (error && !profile) return <LoadError message={error} onRetry={load} />
  if (!profile) return <Skeleton />

  return (
    <>
      <Panel title="Linked accounts" flush>
        <SettingRow label={<label htmlFor="chesscom">Chess.com username</label>} hint="Public games only, no password needed">
          <input
            id="chesscom"
            value={chesscom}
            onChange={event => {
              setChesscom(event.target.value)
              setSaved(false)
            }}
            placeholder="magnuscarlsen"
            className={`${INPUT} w-full`}
          />
        </SettingRow>
        <SettingRow label={<label htmlFor="lichess">Lichess username</label>} hint="Public games only, no password needed">
          <input
            id="lichess"
            value={lichess}
            onChange={event => {
              setLichess(event.target.value)
              setSaved(false)
            }}
            placeholder="DrNykterstein"
            className={`${INPUT} w-full`}
          />
        </SettingRow>
        <SettingRow>
          <Button busy={saving} onClick={save}>
            Save usernames
          </Button>
          {saved && <span className="text-sm text-win">Saved</span>}
          {error && <span className="text-sm text-loss">{error}</span>}
        </SettingRow>
      </Panel>

      <Panel title="Sync" flush>
        {/* a saved username is a different thing to sync */}
        <SyncPanel key={`${profile.chesscomUsername}/${profile.lichessUsername}`} userId={userId} />
      </Panel>

      <Panel title="Your account" flush>
        <SettingRow label="Signed in with Google" hint={auth.currentUser?.email}>
          <Button kind="default" onClick={() => signOut()} className="nav:ml-auto">
            Sign out
          </Button>
        </SettingRow>
        <Download />
        <SettingRow label="Version">
          <span className="nav:ml-auto text-sm text-ink-3">{VERSION}</span>
        </SettingRow>
      </Panel>
      <p className="text-sm text-ink-3">
        Chess pieces by Colin M.L. Burnett, CC BY-SA 3.0, by way of lichess-org/lila.
      </p>
    </>
  )
}

/** The export route, saved as a file. Which accounts it answers is the server's to say. */
function Download() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function download() {
    setBusy(true)
    setError(null)
    try {
      const token = await auth.currentUser?.getIdToken()
      const response = await fetch('/api/export?moves=1&limit=2000', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (response.status === 403) throw new Error('Downloads are not turned on for this account.')
      if (!response.ok) throw new Error(`The download failed (${response.status}).`)
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = 'chess-games.json'
      link.click()
      URL.revokeObjectURL(url)
    } catch (caught) {
      setError(errorText(caught, 'The download failed.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingRow label="Download your data" hint="Games, saved lines and results as JSON">
      <div className="nav:ml-auto flex items-center gap-3 flex-wrap">
        {error && <span className="text-sm text-loss">{error}</span>}
        <Button kind="default" icon="import" busy={busy} busyLabel="Preparing…" onClick={download}>
          Download
        </Button>
      </div>
    </SettingRow>
  )
}

function Analysis({ userId }: { userId: string }) {
  const [analysis, setAnalysis] = useState<AnalysisSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(
    () =>
      getSettings(userId)
        .then(loaded => {
          setAnalysis(loaded)
          setError(null)
        })
        .catch(caught => setError(errorText(caught, 'Could not load your settings.'))),
    [userId],
  )
  useEffect(() => {
    load()
  }, [load])

  if (error) return <LoadError message={error} onRetry={load} />
  if (!analysis) return <Skeleton />
  return (
    <>
      <Notice tone="info">Changes apply to every analysed game at once. Nothing is analysed again.</Notice>
      <AnalysisSettingsPanel userId={userId} settings={analysis} onSaved={setAnalysis} />
      <GameShapePanel />
    </>
  )
}

function SettingsBody({ userId }: { userId: string }) {
  const params = useSearchParams()
  const router = useRouter()
  const raw = params.get('tab')
  const tab: Tab = TABS.find(one => one.value === raw)?.value ?? 'accounts'
  const rawKind = params.get('kind')
  const kind: TagKind = isTagKind(rawKind) ? rawKind : 'mistakes'

  return (
    <>
      <Tabs
        label="Settings"
        tabs={[...TABS]}
        value={tab}
        onChange={next => router.replace(next === 'accounts' ? '/settings' : `/settings?tab=${next}`)}
      />
      <div className={`w-full flex flex-col gap-6 ${tab === 'import' ? 'max-w-[1000px]' : 'max-w-[820px]'}`}>
        {tab === 'accounts' && <Accounts userId={userId} />}
        {tab === 'import' && <ImportedGames userId={userId} />}
        {tab === 'analysis' && <Analysis userId={userId} />}
        {tab === 'tags' && (
          <>
            <Segmented
              label="Which tags"
              options={(Object.keys(TAG_KINDS) as TagKind[]).map(one => ({ value: one, label: TAG_KINDS[one].label }))}
              value={kind}
              onChange={next => router.replace(`/settings?tab=tags&kind=${next}`)}
            />
            {/* keyed, so a tab's draft never carries into the next one */}
            <TagGroupsPanel key={kind} userId={userId} source={TAG_SOURCES[kind]} />
          </>
        )}
      </div>
    </>
  )
}

export default function SettingsPage() {
  return (
    <PageShell title="Settings">
      {user => (
        <Suspense fallback={<Skeleton />}>
          <SettingsBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
