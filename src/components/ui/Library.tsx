import Link from 'next/link'
import Search from '@/components/ui/Search'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import Button from '@/components/Button'

/** One thing in a list: what comes first, its name and tags, a line about it, and what goes last. */
export function ListRow({
  href,
  lead,
  title,
  tags,
  sub,
  children,
}: {
  href: string
  lead?: React.ReactNode
  title: React.ReactNode
  tags?: React.ReactNode
  sub?: React.ReactNode
  /** The trailing slot, outside the link so that it can hold buttons. */
  children?: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-3 px-5 max-nav:px-4 py-3 hover:bg-raised transition-colors">
      {lead}
      <Link href={href} className="group min-w-0 flex-1">
        <span className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-ink group-hover:underline">{title}</span>
          {tags}
        </span>
        {sub && <span className="block text-sm text-ink-3">{sub}</span>}
      </Link>
      {children}
    </div>
  )
}

/** The rows of a list, in one card. */
export function List({ children }: { children: React.ReactNode }) {
  return (
    <section className="bg-surface border border-line rounded-card overflow-hidden divide-y divide-line">
      {children}
    </section>
  )
}

/**
 * A page that lists what you have written or kept: a heading, one search box, chips, the
 * list. What is empty, loading or failed reads the same on every one of them.
 */
export default function Library({
  title,
  sub,
  actions,
  search,
  filters,
  rail,
  error,
  onRetry,
  loading,
  empty,
  count,
  shown,
  onClear,
  before,
  children,
}: {
  title: string
  sub: React.ReactNode
  actions?: React.ReactNode
  search: { value: string; onChange: (value: string) => void; placeholder: string }
  /** Chips or a segmented control, beside the search box. */
  filters?: React.ReactNode
  /** Filters down the side of the list instead, where there are too many for a row. */
  rail?: React.ReactNode
  error?: string | null
  /** Offered while there is nothing to show, which is what a failed read leaves. */
  onRetry?: () => void
  loading: boolean
  /** What to say when there is nothing at all. */
  empty: { title: string; text: string; action?: React.ReactNode }
  /** How many there are, and how many the search leaves. */
  count: number
  shown: number
  onClear: () => void
  /** Drawn between the heading and the search box. */
  before?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <>
      <PageHeader title={title} sub={sub} actions={actions} />
      {error && (
        <Notice
          tone="bad"
          action={
            loading && onRetry && (
              <Button kind="default" size="sm" onClick={onRetry}>
                Try again
              </Button>
            )
          }
        >
          {error}
        </Notice>
      )}
      {before}
      {loading ? (
        !error && <Skeleton rows={6} />
      ) : count === 0 ? (
        <List>
          <EmptyState title={empty.title} action={empty.action}>
            {empty.text}
          </EmptyState>
        </List>
      ) : (
        <>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex-[1_1_240px] max-w-[420px] max-nav:max-w-none">
              <Search {...search} />
            </div>
            {filters && <div className="flex items-center gap-2 flex-wrap">{filters}</div>}
          </div>
          <div className={rail ? 'grid gap-6 nav:grid-cols-[200px_minmax(0,1fr)] items-start' : 'contents'}>
            {rail}
            {shown === 0 ? (
              <List>
                <EmptyState title="Nothing matches" action={<Button kind="default" onClick={onClear}>Clear the search</Button>}>
                  Try another word, or take a filter off.
                </EmptyState>
              </List>
            ) : (
              children
            )}
          </div>
        </>
      )}
    </>
  )
}
