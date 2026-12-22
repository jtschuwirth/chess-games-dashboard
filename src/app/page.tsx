'use client'

import { Suspense } from 'react'
import Board from '@/components/Board'
import ConfigNotice from '@/components/ConfigNotice'
import HomeToday from '@/components/HomeToday'
import PageShell, { Spinner } from '@/components/PageShell'
import { Brand } from '@/components/Sidebar'
import SignInButton from '@/components/SignInButton'
import { Skeleton } from '@/components/ui/States'
import { useAuth } from '@/context/AuthContext'
import { isFirebaseConfigured } from '@/lib/firebase'
import { VERSION } from '@/lib/version'

/** A queen gone for a rook: the kind of move the app is about. */
const SHOWN = '2r2rk1/pp3ppp/3b4/3PpbB1/4n3/1Q3NP1/PP3PBP/2q1R1K1 w - - 0 18'

export default function Home() {
  const { user, loading } = useAuth()

  if (!isFirebaseConfigured) return <ConfigNotice />

  if (loading) {
    return (
      <div className="flex items-center justify-center h-dvh bg-page">
        <title>Chess</title>
        <Spinner />
      </div>
    )
  }

  if (!user) {
    return (
      <main className="min-h-dvh bg-page grid nav:grid-cols-2 items-center justify-items-center gap-10 px-5 py-10 nav:px-16">
        {/* no PageShell here, so this page names its own tab */}
        <title>Chess</title>
        <div className="flex flex-col items-start gap-6 max-w-[460px] nav:justify-self-end">
          <Brand />
          <h1 className="text-2xl nav:text-[38px] nav:leading-[1.13] font-semibold text-ink tracking-[-0.01em]">
            Find out what your games keep getting wrong
          </h1>
          <p className="text-md">
            Bring in your Chess.com and Lichess games, see which openings score, and practise the moves you missed.
          </p>
          <SignInButton />
          <p className="text-sm text-ink-3">
            We only read your public games. No password for either site is needed.
          </p>
          {/* before signing in too, so a deploy can be checked without an account */}
          <p className="text-xs text-ink-3">{VERSION}</p>
        </div>
        <div className="w-full max-w-[458px]">
          <Board fen={SHOWN} orientation="black" highlight={['c7', 'c1']} badge={{ square: 'c1', mark: '??' }} />
        </div>
      </main>
    )
  }

  return (
    <PageShell title="Home" header={false}>
      {signedIn => (
        <Suspense fallback={<Skeleton rows={6} />}>
          <HomeToday userId={signedIn.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
