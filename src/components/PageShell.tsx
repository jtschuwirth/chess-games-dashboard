'use client'

import Link from 'next/link'
import type { User } from 'firebase/auth'
import { useAuth } from '@/context/AuthContext'
import { isFirebaseConfigured } from '@/lib/firebase'
import ConfigNotice from '@/components/ConfigNotice'
import Button from '@/components/Button'
import Sidebar from '@/components/Sidebar'
import PageHeader from '@/components/ui/PageHeader'
import { Notice } from '@/components/ui/States'
import { LINK } from '@/components/ui'

/**
 * A span, not a div, because half its uses sit inside a sentence — "elapsed", "reading
 * the position" — and a div inside a `<p>` is invalid HTML that React reports as a
 * hydration error. `inline-block` keeps the circle a circle; as a flex item it is
 * blockified anyway, which is every other use.
 */
export function Spinner({ size = 'w-8 h-8' }: { size?: string }) {
  return (
    <span
      className={`${size} inline-block border-2 border-line-strong border-t-ink-3 rounded-full animate-spin`}
    />
  )
}

/** Turns whatever was thrown into something a person can read. */
export function errorText(caught: unknown, fallback: string): string {
  return caught instanceof Error && caught.message ? caught.message : fallback
}

/**
 * A load that failed, rather than a spinner that never stops: Firestore reads fail for
 * reasons that have nothing to do with the code — the daily quota, a dropped connection.
 */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Notice
      tone="bad"
      action={
        onRetry && (
          <Button kind="default" size="sm" onClick={onRetry}>
            Try again
          </Button>
        )
      }
    >
      {message}
    </Notice>
  )
}

/**
 * Handles the auth loading / signed-out states once, then hands the signed-in
 * user to the page body.
 */
/** What the app answers to in a tab, after the section that leads. */
const APP = 'Chess'

/**
 * The tab says which section you are in, and says it first.
 *
 * Every page was titled `Chess Games Dashboard`, so eight open tabs were eight identical
 * labels and the only way to find the one with the plan in it was to open them. A browser
 * gives a tab about a dozen characters before it truncates, which means the words that
 * tell one from another have to be the first ones — the section leads and the app's own
 * name trails, where losing it to the ellipsis costs nothing at all.
 *
 * A rendered `<title>` rather than Next's `metadata`, because every page here is a
 * client component behind an auth guard and a client component cannot export metadata.
 * React 19 hoists a `<title>` into the head from wherever it is rendered, which is what
 * makes this possible at all.
 *
 * It was `document.title` in an effect first, and that loses a race you cannot see:
 * **Next streams the metadata at the end of the document**, so the title element arrives
 * *after* hydration has already run the effect, and the page settles back to the layout's
 * default. Nothing overwrites it afterwards, which is what made it look like the effect
 * had never run. Rendering the element puts React in charge of it and there is no race
 * to lose — and the root layout now sets no title of its own, so there is exactly one.
 */
function TabTitle({ tab }: { tab: string }) {
  return <title>{`${tab} · ${APP}`}</title>
}

export default function PageShell({
  title,
  tab,
  header = true,
  children,
}: {
  title: string
  /** What the browser tab calls this, when the heading is too long or too alike for one. */
  tab?: string
  /** Off on a page whose heading is what it is about, which draws its own `PageHeader`. */
  header?: boolean
  children: (user: User) => React.ReactNode
}) {
  const { user, loading } = useAuth()

  /* on every branch, including the spinner: a tab you are waiting on is one you want named */
  const named = <TabTitle tab={tab ?? title} />

  if (!isFirebaseConfigured) return <ConfigNotice />

  if (loading) {
    return (
      <div className="flex items-center justify-center h-dvh bg-page">
        {named}
        <Spinner />
      </div>
    )
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center h-dvh bg-page text-ink-2">
        {named}
        <p>
          Please{' '}
          <Link href="/" className={LINK}>
            sign in
          </Link>{' '}
          to continue.
        </p>
      </div>
    )
  }

  return (
    <Sidebar userId={user.uid}>
      {named}
      <div className="w-full max-w-[1240px] mx-auto px-4 pt-5 pb-8 gap-5 nav:px-8 nav:pt-7 nav:pb-12 nav:gap-6 flex flex-col">
        {header && <PageHeader title={title} />}
        {children(user)}
      </div>
    </Sidebar>
  )
}
